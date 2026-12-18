import { useState } from 'react';
import type { OrganizeOptions } from '../../engine/types';
import type { AiTestResult, PublicSettings } from '../../shared/api';
import { detectProvider, PROVIDER_ORDER, PROVIDERS, type AiProviderId } from '../../shared/providers';
import { api } from '../api';
import { cleanError } from '../format';

interface Props {
  settings: PublicSettings;
  onChange: (s: PublicSettings) => void;
  onToast: (msg: string) => void;
}

function Toggle({ title, text, checked, onChange }: { title: string; text: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <div>
        <b>{title}</b>
        <span>{text}</span>
      </div>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsScreen({ settings: s, onChange, onToast }: Props) {
  const [provider, setProvider] = useState<AiProviderId>(s.ai.provider);
  const [keyInput, setKeyInput] = useState('');
  const [model, setModel] = useState(s.ai.models[s.ai.provider] ?? '');
  const [baseUrl, setBaseUrl] = useState(s.ai.baseUrl ?? PROVIDERS.openai.baseUrl ?? '');
  const [models, setModels] = useState<string[]>([]);
  const [test, setTest] = useState<AiTestResult | 'testing' | null>(null);

  const info = PROVIDERS[provider];
  const detected = keyInput.trim() ? detectProvider(keyInput) : undefined;
  const hasKey = !!s.keys[provider];
  const ready = hasKey || provider === 'openai';

  const save = async (patch: Parameters<typeof api.saveSettings>[0]) => {
    try {
      onChange(await api.saveSettings(patch));
    } catch (e) {
      onToast(cleanError(e));
    }
  };
  const setOption = <K extends keyof OrganizeOptions>(k: K, v: OrganizeOptions[K]) => save({ options: { ...s.options, [k]: v } });

  const chooseProvider = (p: AiProviderId) => {
    setProvider(p);
    setModel(s.ai.models[p] ?? '');
    setModels([]);
    setTest(null);
    save({ ai: { ...s.ai, provider: p } });
  };

  const saveKey = async () => {
    const key = keyInput.trim();
    if (!key) return;
    const target = detected ?? provider;
    try {
      const next = await api.setKey(target, key);
      onChange(next);
      setKeyInput('');
      setProvider(target);
      setModel(next.ai.models[target] ?? '');
      onToast(`Clave de ${PROVIDERS[target].label} guardada`);
      runTest(target, next.ai.models[target] ?? '');
    } catch (e) {
      onToast(cleanError(e));
    }
  };

  const runTest = async (p = provider, m = model) => {
    setTest('testing');
    try {
      const r = await api.testAi(p, m || undefined, p === 'openai' ? baseUrl : undefined);
      setTest(r);
      if (r.models.length) setModels(r.models);
      if (r.model) {
        setModel(r.model);
        onChange(await api.getSettings());
      }
    } catch (e) {
      setTest({ ok: false, message: cleanError(e), models: [] });
    }
  };

  const saveModel = (m: string) => {
    setModel(m);
    save({ ai: { ...s.ai, models: { ...s.ai.models, [provider]: m.trim() || undefined } } });
  };

  const modelOptions = [...new Set([...(models.length ? models : []), ...info.suggested])];

  return (
    <div className="scroll">
      <div className="settings">
        <h1 className="page-title">Ajustes</h1>
        <p className="lede">Todo funciona sin internet. La IA es opcional y solo sirve para afinar títulos difíciles.</p>

        <section className="section">
          <h2>Inteligencia artificial</h2>
          <p>
            Con una clave, la IA revisa los títulos que el análisis no reconoce del todo: nombres raros, años, sagas y si algo es anime o
            documental. Solo se envían los nombres de los archivos, nunca su contenido. Si la IA falla, se ordena igual sin ella.
          </p>

          <div className="field">
            <label htmlFor="key">Pega tu clave</label>
            <div className="inline">
              <input
                id="key"
                className="input mono"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="AQ.…  nvapi-…  sk-ant-…"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveKey()}
              />
              <button className="btn primary" disabled={!keyInput.trim()} onClick={saveKey}>
                Guardar clave
              </button>
            </div>
            <span className="hint">
              {keyInput.trim()
                ? detected
                  ? `Es una clave de ${PROVIDERS[detected].label}.`
                  : `No reconozco el formato; se guardará para ${info.label}.`
                : s.encrypted
                  ? 'La clave se guarda cifrada con tu usuario de Windows y solo se usa para hablar con el proveedor que elijas.'
                  : 'La clave se guarda en tu equipo y solo se usa para hablar con el proveedor que elijas.'}
            </span>
          </div>

          <div className="field">
            <span className="label">Proveedor</span>
            <div className="segmented" role="group" aria-label="Proveedor de IA">
              {PROVIDER_ORDER.map((p) => (
                <button key={p} aria-pressed={provider === p} onClick={() => chooseProvider(p)}>
                  {s.keys[p] && <span className="dot" title="Clave guardada" />}
                  {PROVIDERS[p].label}
                </button>
              ))}
            </div>
            <span className="hint">
              {hasKey ? (
                <>
                  Clave guardada: <span className="mono">{s.keys[provider]}</span>.{' '}
                  <button
                    className="link"
                    onClick={async () => {
                      onChange(await api.removeKey(provider));
                      setTest(null);
                    }}
                  >
                    Quitar clave
                  </button>
                </>
              ) : provider === 'openai' ? (
                'No necesita clave: usa un programa de IA que tengas instalado en este equipo.'
              ) : (
                <>
                  Aún no hay clave de {info.label}.{' '}
                  {info.keyUrl && (
                    <button className="link" onClick={() => api.openExternal(info.keyUrl!)}>
                      Conseguir una clave
                    </button>
                  )}
                </>
              )}
            </span>
          </div>

          {provider === 'openai' && (
            <div className="field">
              <label htmlFor="baseUrl">Dirección del servidor</label>
              <input
                id="baseUrl"
                className="input mono"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                onBlur={() => save({ ai: { ...s.ai, baseUrl } })}
              />
              <span className="hint">Ollama usa http://localhost:11434/v1 y LM Studio http://localhost:1234/v1.</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="model">Modelo</label>
            <div className="inline">
              <input
                id="model"
                className="input mono"
                list="models"
                placeholder={info.defaultModel}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                onBlur={(e) => saveModel(e.target.value)}
              />
              <datalist id="models">
                {modelOptions.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <button className="btn" disabled={!ready || test === 'testing'} onClick={() => runTest()}>
                {test === 'testing' ? 'Probando…' : 'Probar conexión'}
              </button>
            </div>
            <span className="hint">Déjalo vacío para usar {info.defaultModel}. Al probar la conexión se cargan los modelos de tu cuenta.</span>
            {test && test !== 'testing' && <span className={`status ${test.ok ? 'ok' : 'err'}`}>{test.message}</span>}
          </div>

          <Toggle
            title="Usar IA al analizar"
            text={ready ? `Se usará ${info.label}.` : 'Guarda una clave para activarla.'}
            checked={s.ai.enabled && ready}
            onChange={(v) => save({ ai: { ...s.ai, enabled: v, provider } })}
          />
        </section>

        <section className="section">
          <h2>Cómo se ordena</h2>
          <p>Estas opciones cambian los nombres y carpetas que se proponen. Siempre ves el plan antes de mover nada, salvo que actives el modo automático.</p>
          <Toggle
            title="Títulos de episodio"
            text="Añade el título al nombre del episodio cuando viene en el archivo: «Serie - S01E02 - Título»."
            checked={s.options.episodeTitles}
            onChange={(v) => setOption('episodeTitles', v)}
          />
          <Toggle
            title="Colecciones de películas"
            text="Junta las sagas en una carpeta: «Toy Story (Colección)»."
            checked={s.options.collections}
            onChange={(v) => setOption('collections', v)}
          />
          <Toggle
            title="Anime aparte"
            text="Pone el anime en su propia carpeta en lugar de mezclarlo con las series."
            checked={s.options.separateAnime}
            onChange={(v) => setOption('separateAnime', v)}
          />
          <Toggle
            title="Carpeta de temporada siempre"
            text="Crea «Temporada 1» aunque la serie tenga una sola temporada."
            checked={s.options.seasonFolders === 'always'}
            onChange={(v) => setOption('seasonFolders', v ? 'always' : 'auto')}
          />
          <Toggle
            title="Basura a la papelera"
            text="Envía Thumbs.db, desktop.ini y similares a la papelera de reciclaje."
            checked={s.options.trashJunk}
            onChange={(v) => setOption('trashJunk', v)}
          />
          <Toggle
            title="Quitar carpetas vacías"
            text="Elimina las carpetas que quedan vacías después de ordenar."
            checked={s.options.removeEmptyDirs}
            onChange={(v) => setOption('removeEmptyDirs', v)}
          />
        </section>

        <section className="section">
          <h2>Modo automático</h2>
          <Toggle
            title="Organizar sin mostrar el plan"
            text="En cuanto termina el análisis, mueve todo directamente. Siempre puedes deshacerlo desde el historial."
            checked={s.autoOrganize}
            onChange={(v) => save({ autoOrganize: v })}
          />
        </section>
      </div>
    </div>
  );
}
