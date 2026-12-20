import { useState } from 'react';
import type { OrganizeOptions } from '../../engine/types';
import type { AiTestResult, PublicSettings, Settings } from '../../shared/api';
import { L, type Lang, type ThemePref } from '../../shared/i18n';
import { detectProvider, PROVIDER_ORDER, PROVIDERS, type AiProviderId } from '../../shared/providers';
import { api } from '../api';
import { cleanError } from '../format';

interface Props {
  settings: PublicSettings;
  ui: Settings['ui'];
  onUiChange: (patch: Partial<Settings['ui']>) => void;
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

export function SettingsScreen({ settings: s, ui, onUiChange, onChange, onToast }: Props) {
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
      onToast(L(`Clave de ${PROVIDERS[target].label} guardada`, `${PROVIDERS[target].label} key saved`));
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

  const themes: Array<{ id: ThemePref; label: string }> = [
    { id: 'system', label: L('Como Windows', 'Same as Windows') },
    { id: 'light', label: L('Claro', 'Light') },
    { id: 'dark', label: L('Oscuro', 'Dark') },
  ];
  const langs: Array<{ id: Lang; label: string }> = [
    { id: 'es', label: 'Español' },
    { id: 'en', label: 'English' },
  ];

  return (
    <div className="scroll">
      <div className="settings">
        <h1 className="page-title">{L('Ajustes', 'Settings')}</h1>
        <p className="lede">{L('Todo funciona sin internet. La IA es opcional y solo sirve para afinar títulos difíciles.', 'Everything works offline. AI is optional and only helps with tricky titles.')}</p>

        <section className="section">
          <h2>{L('Apariencia e idioma', 'Appearance and language')}</h2>
          <div className="field">
            <span className="label" id="theme-label">
              {L('Tema', 'Theme')}
            </span>
            <div className="segmented" role="group" aria-labelledby="theme-label">
              {themes.map((t) => (
                <button key={t.id} aria-pressed={ui.theme === t.id} onClick={() => onUiChange({ theme: t.id })}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label" id="lang-label">
              {L('Idioma', 'Language')}
            </span>
            <div className="segmented" role="group" aria-labelledby="lang-label">
              {langs.map((l) => (
                <button key={l.id} lang={l.id} aria-pressed={(ui.language ?? 'es') === l.id} onClick={() => onUiChange({ language: l.id })}>
                  {l.label}
                </button>
              ))}
            </div>
            <span className="hint">
              {L(
                'Las carpetas que se crean (Películas, Series, Documentos...) conservan su nombre en español en los dos idiomas, para que cambiar el idioma no reordene lo que ya está ordenado.',
                'The folders it creates (Películas, Series, Documentos...) keep their Spanish names in both languages, so switching languages never re-sorts what is already sorted.',
              )}
            </span>
          </div>
        </section>

        <section className="section">
          <h2>{L('Inteligencia artificial', 'Artificial intelligence')}</h2>
          <p>
            {L(
              'Con una clave, la IA revisa los títulos que el análisis no reconoce del todo: nombres raros, años, sagas y si algo es anime o documental. Solo se envían los nombres de los archivos, nunca su contenido. Si la IA falla, se ordena igual sin ella.',
              'With a key, AI checks the titles the analysis does not fully recognize: odd names, years, sagas and whether something is anime or a documentary. Only file names are sent, never their contents. If the AI fails, everything is still sorted without it.',
            )}
          </p>

          <div className="field">
            <label htmlFor="key">{L('Pega tu clave', 'Paste your key')}</label>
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
                {L('Guardar clave', 'Save key')}
              </button>
            </div>
            <span className="hint">
              {keyInput.trim()
                ? detected
                  ? L(`Es una clave de ${PROVIDERS[detected].label}.`, `This is a ${PROVIDERS[detected].label} key.`)
                  : L(`No reconozco el formato; se guardará para ${info.label}.`, `Unknown format; it will be saved for ${info.label}.`)
                : s.encrypted
                  ? L(
                      'La clave se guarda cifrada con tu usuario de Windows y solo se usa para hablar con el proveedor que elijas.',
                      'The key is stored encrypted with your Windows user and is only used to talk to the provider you choose.',
                    )
                  : L('La clave se guarda en tu equipo y solo se usa para hablar con el proveedor que elijas.', 'The key is stored on this computer and is only used to talk to the provider you choose.')}
            </span>
          </div>

          <div className="field">
            <span className="label" id="provider-label">
              {L('Proveedor', 'Provider')}
            </span>
            <div className="segmented" role="group" aria-labelledby="provider-label">
              {PROVIDER_ORDER.map((p) => (
                <button key={p} aria-pressed={provider === p} onClick={() => chooseProvider(p)}>
                  {s.keys[p] && <span className="dot" title={L('Clave guardada', 'Key saved')} />}
                  {PROVIDERS[p].label}
                </button>
              ))}
            </div>
            <span className="hint">
              {hasKey ? (
                <>
                  {L('Clave guardada:', 'Saved key:')} <span className="mono">{s.keys[provider]}</span>.{' '}
                  <button
                    className="link"
                    onClick={async () => {
                      onChange(await api.removeKey(provider));
                      setTest(null);
                    }}
                  >
                    {L('Quitar clave', 'Remove key')}
                  </button>
                </>
              ) : provider === 'openai' ? (
                L('No necesita clave: usa un programa de IA que tengas instalado en este equipo.', 'No key needed: it uses an AI program installed on this computer.')
              ) : (
                <>
                  {L(`Aún no hay clave de ${info.label}.`, `No ${info.label} key yet.`)}{' '}
                  {info.keyUrl && (
                    <button className="link" onClick={() => api.openExternal(info.keyUrl!)}>
                      {L('Conseguir una clave', 'Get a key')}
                    </button>
                  )}
                </>
              )}
            </span>
          </div>

          {provider === 'openai' && (
            <div className="field">
              <label htmlFor="baseUrl">{L('Dirección del servidor', 'Server address')}</label>
              <input
                id="baseUrl"
                className="input mono"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                onBlur={() => save({ ai: { ...s.ai, baseUrl } })}
              />
              <span className="hint">{L('Ollama usa http://localhost:11434/v1 y LM Studio http://localhost:1234/v1.', 'Ollama uses http://localhost:11434/v1 and LM Studio http://localhost:1234/v1.')}</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="model">{L('Modelo', 'Model')}</label>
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
                {test === 'testing' ? L('Probando…', 'Testing…') : L('Probar conexión', 'Test connection')}
              </button>
            </div>
            <span className="hint">
              {L(
                `Déjalo vacío para usar ${info.defaultModel}. Al probar la conexión se cargan los modelos de tu cuenta.`,
                `Leave it empty to use ${info.defaultModel}. Testing the connection loads the models in your account.`,
              )}
            </span>
            {test && test !== 'testing' && <span className={`status ${test.ok ? 'ok' : 'err'}`}>{test.message}</span>}
          </div>

          <Toggle
            title={L('Usar IA al analizar', 'Use AI when analyzing')}
            text={ready ? L(`Se usará ${info.label}.`, `${info.label} will be used.`) : L('Guarda una clave para activarla.', 'Save a key to turn it on.')}
            checked={s.ai.enabled && ready}
            onChange={(v) => save({ ai: { ...s.ai, enabled: v, provider } })}
          />
        </section>

        <section className="section">
          <h2>{L('Cómo se ordena', 'How it sorts')}</h2>
          <p>
            {L(
              'Estas opciones cambian los nombres y carpetas que se proponen. Siempre ves el plan antes de mover nada, salvo que actives el modo automático.',
              'These options change the names and folders it proposes. You always see the plan before anything moves, unless you turn on automatic mode.',
            )}
          </p>
          <Toggle
            title={L('Títulos de episodio', 'Episode titles')}
            text={L(
              'Añade el título al nombre del episodio cuando viene en el archivo: «Serie - S01E02 - Título».',
              'Adds the title to the episode name when the file has it: "Series - S01E02 - Title".',
            )}
            checked={s.options.episodeTitles}
            onChange={(v) => setOption('episodeTitles', v)}
          />
          <Toggle
            title={L('Colecciones de películas', 'Movie collections')}
            text={L('Junta las sagas en una carpeta: «Toy Story (Colección)».', 'Groups sagas into one folder: "Toy Story (Colección)".')}
            checked={s.options.collections}
            onChange={(v) => setOption('collections', v)}
          />
          <Toggle
            title={L('Anime aparte', 'Anime separately')}
            text={L('Pone el anime en su propia carpeta en lugar de mezclarlo con las series.', 'Puts anime in its own folder instead of mixing it with series.')}
            checked={s.options.separateAnime}
            onChange={(v) => setOption('separateAnime', v)}
          />
          <Toggle
            title={L('Carpeta de temporada siempre', 'Always a season folder')}
            text={L('Crea «Temporada 1» aunque la serie tenga una sola temporada.', 'Creates "Temporada 1" even when the series has a single season.')}
            checked={s.options.seasonFolders === 'always'}
            onChange={(v) => setOption('seasonFolders', v ? 'always' : 'auto')}
          />
          <Toggle
            title={L('Aviso de episodios que faltan', 'Missing-episodes note')}
            text={L(
              'Deja «Faltan episodios.txt» en cada serie incompleta, con los episodios y temporadas que faltan para que sepas qué descargar.',
              'Leaves "Faltan episodios.txt" in each incomplete series, listing the missing episodes and seasons so you know what to download.',
            )}
            checked={s.options.missingEpisodesNote}
            onChange={(v) => setOption('missingEpisodesNote', v)}
          />
          <Toggle
            title={L('Basura a la papelera', 'Junk to the Recycle Bin')}
            text={L('Envía Thumbs.db, desktop.ini y similares a la papelera de reciclaje.', 'Sends Thumbs.db, desktop.ini and the like to the Recycle Bin.')}
            checked={s.options.trashJunk}
            onChange={(v) => setOption('trashJunk', v)}
          />
          <Toggle
            title={L('Quitar carpetas vacías', 'Remove empty folders')}
            text={L('Elimina las carpetas que quedan vacías después de ordenar.', 'Deletes the folders left empty after sorting.')}
            checked={s.options.removeEmptyDirs}
            onChange={(v) => setOption('removeEmptyDirs', v)}
          />
        </section>

        <section className="section">
          <h2>{L('Modo automático', 'Automatic mode')}</h2>
          <Toggle
            title={L('Organizar sin mostrar el plan', 'Organize without showing the plan')}
            text={L(
              'En cuanto termina el análisis, mueve todo directamente. Siempre puedes deshacerlo desde el historial.',
              'As soon as the analysis finishes, it moves everything right away. You can always undo it from History.',
            )}
            checked={s.autoOrganize}
            onChange={(v) => save({ autoOrganize: v })}
          />
        </section>
      </div>
    </div>
  );
}
