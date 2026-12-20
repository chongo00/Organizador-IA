import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExecutionResult, Plan, ProgressEvent } from '../engine/types';
import type { PublicSettings, Settings } from '../shared/api';
import { L, setLang, type Lang } from '../shared/i18n';
import { api } from './api';
import { cleanError, fileCount, folderName } from './format';
import { HelpDialog } from './HelpDialog';
import { IconMoon, IconSun, Logo } from './icons';
import { DropScreen } from './screens/DropScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { PlanScreen } from './screens/PlanScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { ResultScreen } from './screens/ResultScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { resolveTheme, watchSystemTheme } from './theme';

type View = 'organize' | 'history' | 'settings';
type Ui = Settings['ui'];

export type Stage =
  | { kind: 'idle'; error?: string }
  | { kind: 'analyzing'; root: string }
  | { kind: 'plan'; plan: Plan; skip: Set<string> }
  | { kind: 'executing'; plan: Plan }
  | { kind: 'result'; plan: Plan; result: ExecutionResult }
  | { kind: 'undoing'; plan: Plan };

export const APP_NAME = 'Sortify';

export default function App({ initialUi }: { initialUi: Ui }) {
  const [view, setView] = useState<View>('organize');
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [progress, setProgress] = useState<ProgressEvent | null>(null);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [ui, setUi] = useState<Ui>(initialUi);
  const [shownTheme, setShownTheme] = useState(() => resolveTheme(initialUi.theme));
  const dragDepth = useRef(0);
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const lang: Lang = ui.language ?? 'es';

  // El idioma se fija antes de pintar para que todos los textos salgan ya traducidos
  const adoptUi = (next: Ui) => {
    setLang(next.language ?? 'es');
    setUi(next);
  };

  useEffect(() => {
    api.getSettings().then((s) => {
      setSettings(s);
      adoptUi(s.ui);
    });
    return api.onProgress(setProgress);
  }, []);

  useEffect(() => watchSystemTheme(ui.theme, setShownTheme), [ui.theme]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const changeUi = async (patch: Partial<Ui>) => {
    const next = { ...ui, ...patch };
    adoptUi(next);
    try {
      setSettings(await api.saveSettings({ ui: next }));
    } catch (e) {
      setToast(cleanError(e));
    }
  };

  const busy = stage.kind === 'analyzing' || stage.kind === 'executing' || stage.kind === 'undoing';

  const execute = useCallback(async (plan: Plan, skip: Set<string>) => {
    setProgress(null);
    setStage({ kind: 'executing', plan });
    try {
      const result = await api.execute(plan.id, [...skip]);
      setStage({ kind: 'result', plan, result });
    } catch (e) {
      setStage({ kind: 'idle', error: cleanError(e) });
    }
  }, []);

  const analyze = useCallback(
    async (root: string) => {
      if (['analyzing', 'executing', 'undoing'].includes(stageRef.current.kind)) return;
      setView('organize');
      setProgress(null);
      setStage({ kind: 'analyzing', root });
      try {
        const plan = await api.analyze(root);
        const s = await api.getSettings();
        setSettings(s);
        if (s.autoOrganize && plan.stats.ops + plan.stats.notes > 0) await execute(plan, new Set());
        else setStage({ kind: 'plan', plan, skip: new Set() });
      } catch (e) {
        const msg = cleanError(e);
        // "Cancelado" es la señal interna de que el usuario detuvo el análisis, no un error
        setStage({ kind: 'idle', error: msg === 'Cancelado' ? undefined : msg });
      }
    },
    [execute],
  );

  useEffect(() => api.onOpenFolder((p) => analyze(p)), [analyze]);

  const pick = async () => {
    const p = await api.pickFolder();
    if (p) analyze(p);
  };

  const undo = async (plan: Plan, result: ExecutionResult) => {
    setProgress(null);
    setStage({ kind: 'undoing', plan });
    try {
      const r = await api.undo(result.journalId);
      setToast(
        r.failed
          ? L(`Se restauraron ${r.restored} archivos; ${r.failed} no se pudieron devolver`, `${r.restored} files restored; ${r.failed} could not be put back`)
          : L(`Todo volvió a como estaba (${fileCount(r.restored)})`, `Everything is back as it was (${fileCount(r.restored)})`),
      );
      setStage({ kind: 'idle' });
    } catch (e) {
      setStage({ kind: 'result', plan, result });
      setToast(cleanError(e));
    }
  };

  // Arrastrar y soltar una carpeta en cualquier parte de la ventana
  const onDragEnter = (e: React.DragEvent) => {
    if (busy || !e.dataTransfer.types.includes('Files')) return;
    dragDepth.current++;
    setDragging(true);
  };
  const onDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (!dragDepth.current) setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (busy) return;
    const file = e.dataTransfer.files[0];
    if (!file) return;
    const p = api.pathForFile(file);
    if (p) analyze(p);
  };

  let content: React.ReactNode;
  if (view === 'history') content = <HistoryScreen busy={busy} lang={lang} onToast={setToast} />;
  else if (view === 'settings')
    content = settings && <SettingsScreen settings={settings} ui={ui} onUiChange={changeUi} onChange={setSettings} onToast={setToast} />;
  else if (stage.kind === 'analyzing')
    content = (
      <ProgressScreen
        mode="analyze"
        title={L(`Analizando ${folderName(stage.root)}`, `Analyzing ${folderName(stage.root)}`)}
        progress={progress}
        onCancel={() => api.cancel()}
      />
    );
  else if (stage.kind === 'executing')
    content = (
      <ProgressScreen
        mode="execute"
        title={L(`Organizando ${stage.plan.rootName}`, `Organizing ${stage.plan.rootName}`)}
        progress={progress}
        onCancel={() => api.cancel()}
      />
    );
  else if (stage.kind === 'undoing') content = <ProgressScreen mode="undo" title={L('Deshaciendo los cambios', 'Undoing the changes')} progress={progress} />;
  else if (stage.kind === 'plan')
    content = (
      <PlanScreen
        plan={stage.plan}
        skip={stage.skip}
        onSkipChange={(skip) => setStage({ ...stage, skip })}
        onRun={() => execute(stage.plan, stage.skip)}
        onPick={pick}
        onReanalyze={() => analyze(stage.plan.root)}
        onClose={() => setStage({ kind: 'idle' })}
        aiEnabled={!!settings?.ai.enabled}
      />
    );
  else if (stage.kind === 'result')
    content = (
      <ResultScreen
        plan={stage.plan}
        result={stage.result}
        onOpen={() => api.openPath(stage.plan.root).catch((e) => setToast(cleanError(e)))}
        onUndo={() => undo(stage.plan, stage.result)}
        onAgain={() => analyze(stage.plan.root)}
        onNew={() => setStage({ kind: 'idle' })}
      />
    );
  else content = <DropScreen error={stage.error} recent={settings?.recent ?? []} onPick={pick} onOpen={analyze} />;

  const nav: Array<{ id: View; label: string }> = [
    { id: 'organize', label: L('Organizar', 'Organize') },
    { id: 'history', label: L('Historial', 'History') },
    { id: 'settings', label: L('Ajustes', 'Settings') },
  ];
  const toDark = shownTheme === 'light';

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span>{APP_NAME}</span>
        </div>
        <div className="topbar-end">
          <nav aria-label={L('Secciones', 'Sections')}>
            {nav.map((n) => (
              <button key={n.id} aria-current={view === n.id ? 'page' : undefined} onClick={() => setView(n.id)}>
                {n.label}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button className="tool-btn" aria-haspopup="dialog" onClick={() => setHelpOpen(true)}>
              {L('Ayuda', 'Help')}
            </button>
            <button
              className="icon-btn"
              aria-label={toDark ? L('Cambiar a modo oscuro', 'Switch to dark mode') : L('Cambiar a modo claro', 'Switch to light mode')}
              title={toDark ? L('Modo oscuro', 'Dark mode') : L('Modo claro', 'Light mode')}
              onClick={() => changeUi({ theme: toDark ? 'dark' : 'light' })}
            >
              {toDark ? <IconMoon /> : <IconSun />}
            </button>
            <div className="lang" role="group" aria-label={L('Idioma', 'Language')}>
              <button lang="es" title="Español" aria-pressed={lang === 'es'} onClick={() => changeUi({ language: 'es' })}>
                ES
              </button>
              <button lang="en" title="English" aria-pressed={lang === 'en'} onClick={() => changeUi({ language: 'en' })}>
                EN
              </button>
            </div>
          </div>
        </div>
      </header>
      <main className="main" onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
        {content}
        {dragging && <div className="drag-veil">{L('Suelta la carpeta para analizarla', 'Drop the folder to analyze it')}</div>}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </main>
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
