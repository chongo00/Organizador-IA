import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExecutionResult, Plan, ProgressEvent } from '../engine/types';
import type { PublicSettings } from '../shared/api';
import { api } from './api';
import { cleanError, plural } from './format';
import { IconFolder, IconHistory, IconSettings, Logo } from './icons';
import { DropScreen } from './screens/DropScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { PlanScreen } from './screens/PlanScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { ResultScreen } from './screens/ResultScreen';
import { SettingsScreen } from './screens/SettingsScreen';

type View = 'organize' | 'history' | 'settings';

export type Stage =
  | { kind: 'idle'; error?: string }
  | { kind: 'analyzing'; root: string }
  | { kind: 'plan'; plan: Plan; skip: Set<string> }
  | { kind: 'executing'; plan: Plan }
  | { kind: 'result'; plan: Plan; result: ExecutionResult }
  | { kind: 'undoing'; plan: Plan };

export default function App() {
  const [view, setView] = useState<View>('organize');
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [progress, setProgress] = useState<ProgressEvent | null>(null);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const dragDepth = useRef(0);
  const stageRef = useRef(stage);
  stageRef.current = stage;

  useEffect(() => {
    api.getSettings().then(setSettings);
    return api.onProgress(setProgress);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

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
        if (s.autoOrganize && plan.stats.ops > 0) await execute(plan, new Set());
        else setStage({ kind: 'plan', plan, skip: new Set() });
      } catch (e) {
        const msg = cleanError(e);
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
      setToast(r.failed ? `Se restauraron ${r.restored} archivos; ${r.failed} no se pudieron devolver` : `Todo volvió a como estaba (${plural(r.restored, 'archivo', 'archivos')})`);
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
  if (view === 'history') content = <HistoryScreen busy={busy} onToast={setToast} />;
  else if (view === 'settings')
    content = settings && <SettingsScreen settings={settings} onChange={setSettings} onToast={setToast} />;
  else if (stage.kind === 'analyzing')
    content = <ProgressScreen mode="analyze" title={`Analizando ${stage.root.split(/[\\/]/).filter(Boolean).pop() ?? stage.root}`} progress={progress} onCancel={() => api.cancel()} />;
  else if (stage.kind === 'executing')
    content = <ProgressScreen mode="execute" title={`Organizando ${stage.plan.rootName}`} progress={progress} onCancel={() => api.cancel()} />;
  else if (stage.kind === 'undoing') content = <ProgressScreen mode="undo" title="Deshaciendo los cambios" progress={progress} />;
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

  const nav: Array<{ id: View; label: string; icon: React.ReactNode }> = [
    { id: 'organize', label: 'Organizar', icon: <IconFolder /> },
    { id: 'history', label: 'Historial', icon: <IconHistory /> },
    { id: 'settings', label: 'Ajustes', icon: <IconSettings /> },
  ];

  return (
    <div className="app">
      <nav className="rail" aria-label="Secciones">
        <div className="rail-logo">
          <Logo />
        </div>
        {nav.map((n) => (
          <button key={n.id} aria-current={view === n.id ? 'page' : undefined} onClick={() => setView(n.id)}>
            {n.icon}
            {n.label}
          </button>
        ))}
      </nav>
      <main className="main" onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
        {content}
        {dragging && <div className="drag-veil">Suelta la carpeta para analizarla</div>}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}
