import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, safeStorage, shell } from 'electron';
import { promises as fsp, statSync } from 'fs';
import path from 'path';
import { analyzeFolder, executePlan, listHistory, testConnection, undoJournal } from '../src/engine';
import { DEFAULT_OPTIONS, type Plan, type ProgressEvent } from '../src/engine/types';
import { IPC, type PublicSettings, type Settings } from '../src/shared/api';
import { L, langFromLocale, setLang } from '../src/shared/i18n';
import { ALLOWED_LINKS, PROVIDER_ORDER, PROVIDERS, type AiProviderId } from '../src/shared/providers';

// Nombre visible de la app. La carpeta de instalación y la de datos conservan el nombre antiguo
// ("Organizador IA") para no perder ajustes, claves e historial al actualizar.
const APP_NAME = 'Sortify';

app.setAppUserModelId('com.organizadoria.app');
// Solo para pruebas automáticas: guarda ajustes e historial en otra carpeta
if (process.env.ORGANIZADOR_DATA) app.setPath('userData', process.env.ORGANIZADOR_DATA);

const userData = () => app.getPath('userData');
const settingsFile = () => path.join(userData(), 'ajustes.json');
const keysFile = () => path.join(userData(), 'claves.json');
const journalDir = () => path.join(userData(), 'historial');

let win: BrowserWindow | null = null;
const plans = new Map<string, Plan>();
let current: { cancelled: boolean } | null = null;
let busy = false;

// ---------------------------------------------------------------------------
// Ajustes y claves

const DEFAULT_SETTINGS: Settings = {
  options: DEFAULT_OPTIONS,
  autoOrganize: false,
  ai: { enabled: false, provider: 'gemini', models: {} },
  recent: [],
  ui: { theme: 'system' },
};

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, data: unknown) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fsp.rename(tmp, file);
}

async function loadSettings(): Promise<Settings> {
  const s = await readJson<Partial<Settings>>(settingsFile(), {});
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    options: { ...DEFAULT_OPTIONS, ...s.options },
    ai: { ...DEFAULT_SETTINGS.ai, ...s.ai, models: { ...s.ai?.models } },
    recent: Array.isArray(s.recent) ? s.recent : [],
    ui: { ...DEFAULT_SETTINGS.ui, language: langFromLocale(app.getLocale()), ...s.ui },
  };
}

/** Aplica el idioma y el tema guardados (el tema también cambia la barra de título de Windows) */
function applyUi(s: Settings) {
  setLang(s.ui.language ?? langFromLocale(app.getLocale()));
  nativeTheme.themeSource = s.ui.theme;
  if (win && !win.isDestroyed()) win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#161B22' : '#E9ECEF');
}

type StoredKeys = Partial<Record<AiProviderId, { enc: boolean; value: string }>>;

async function loadKey(provider: AiProviderId): Promise<string> {
  const keys = await readJson<StoredKeys>(keysFile(), {});
  const k = keys[provider];
  if (!k) return '';
  try {
    return k.enc ? safeStorage.decryptString(Buffer.from(k.value, 'base64')) : k.value;
  } catch {
    return '';
  }
}

async function publicSettings(): Promise<PublicSettings> {
  const s = await loadSettings();
  const keys: PublicSettings['keys'] = {};
  for (const p of PROVIDER_ORDER) {
    const k = await loadKey(p);
    if (k) keys[p] = k.length > 12 ? `${k.slice(0, 6)}…${k.slice(-4)}` : '••••';
  }
  return { ...s, keys, encrypted: safeStorage.isEncryptionAvailable() };
}

async function saveSettings(patch: Partial<Settings>) {
  const s = await loadSettings();
  const next: Settings = {
    ...s,
    ...patch,
    options: { ...s.options, ...patch.options },
    ai: { ...s.ai, ...patch.ai, models: { ...s.ai.models, ...patch.ai?.models } },
    ui: { ...s.ui, ...patch.ui },
  };
  await writeJson(settingsFile(), next);
  if (patch.ui) applyUi(next);
}

async function setKey(provider: AiProviderId, key: string) {
  const keys = await readJson<StoredKeys>(keysFile(), {});
  const value = key.trim();
  if (!value) delete keys[provider];
  else if (safeStorage.isEncryptionAvailable()) keys[provider] = { enc: true, value: safeStorage.encryptString(value).toString('base64') };
  else keys[provider] = { enc: false, value };
  await writeJson(keysFile(), keys);
}

async function addRecent(root: string) {
  const s = await loadSettings();
  const recent = [root, ...s.recent.filter((r) => r.toLowerCase() !== root.toLowerCase())].slice(0, 6);
  await saveSettings({ recent });
}

// ---------------------------------------------------------------------------
// Ventana

function send(channel: string, value: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value);
}

function progress(e: ProgressEvent) {
  send(IPC.progress, e);
  if (win && !win.isDestroyed()) {
    if (e.phase === 'done') win.setProgressBar(-1);
    else if (e.total > 0) win.setProgressBar(Math.min(1, e.current / e.total));
  }
}

function folderFromArgs(argv: string[]): string | undefined {
  for (const a of argv.slice(1)) {
    if (a.startsWith('-') || a.toLowerCase().endsWith('.exe') || a === '.') continue;
    try {
      if (statSync(a).isDirectory()) return path.resolve(a);
    } catch {
      /* no es una carpeta */
    }
  }
  return undefined;
}

function createWindow(s: Settings) {
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 920,
    minHeight: 620,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#161B22' : '#E9ECEF',
    title: APP_NAME,
    autoHideMenuBar: true,
    show: false,
    icon: path.join(__dirname, '../../build-resources/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win?.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:') && !url.startsWith(process.env.VITE_DEV_SERVER_URL ?? '\0')) e.preventDefault();
  });
  win.on('close', (e) => {
    if (!busy || !win) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: [L('Seguir organizando', 'Keep organizing'), L('Detener y cerrar', 'Stop and close')],
      defaultId: 0,
      cancelId: 0,
      title: L('Organizando', 'Organizing'),
      message: L('Todavía se están moviendo archivos.', 'Files are still being moved.'),
      detail: L(
        'Si cierras ahora se detiene en el archivo actual. Lo que ya se movió queda en el historial y se puede deshacer.',
        'If you close now it stops at the current file. Whatever was already moved stays in the history and can be undone.',
      ),
    });
    if (choice === 0) e.preventDefault();
    else if (current) current.cancelled = true;
  });

  const dev = process.env.VITE_DEV_SERVER_URL;
  // El idioma y el tema van en la dirección para que la primera imagen ya salga como el usuario la dejó
  const query = { lang: s.ui.language ?? langFromLocale(app.getLocale()), theme: s.ui.theme };
  if (dev) win.loadURL(`${dev}?${new URLSearchParams(query)}`);
  else win.loadFile(path.join(__dirname, '../../dist/index.html'), { query });

  const initial = folderFromArgs(process.argv);
  if (initial) win.webContents.once('did-finish-load', () => send(IPC.openFolder, initial));
}

// ---------------------------------------------------------------------------
// Acciones

function registerIpc() {
  ipcMain.handle(IPC.pickFolder, async () => {
    const r = await dialog.showOpenDialog(win!, { title: L('Elige la carpeta que quieres organizar', 'Choose the folder you want to organize'), properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle(IPC.analyze, async (_e, root: string) => {
    if (busy) throw new Error(L('Ya hay una tarea en curso', 'Another task is already running'));
    busy = true;
    current = { cancelled: false };
    try {
      const s = await loadSettings();
      let ai = null;
      if (s.ai.enabled) {
        const provider = s.ai.provider;
        const apiKey = await loadKey(provider);
        if (apiKey || provider === 'openai') ai = { provider, apiKey, model: s.ai.models[provider], baseUrl: s.ai.baseUrl };
      }
      const plan = await analyzeFolder(root, { options: s.options, ai, onProgress: progress, signal: current });
      plans.clear();
      plans.set(plan.id, plan);
      await addRecent(plan.root);
      return plan;
    } finally {
      busy = false;
      win?.setProgressBar(-1);
    }
  });

  ipcMain.handle(IPC.execute, async (_e, planId: string, skipUnits: string[]) => {
    const plan = plans.get(planId);
    if (!plan) throw new Error(L('El análisis ya no está disponible; vuelve a analizar la carpeta', 'That analysis is no longer available; analyze the folder again'));
    if (busy) throw new Error(L('Ya hay una tarea en curso', 'Another task is already running'));
    busy = true;
    current = { cancelled: false };
    const skip = new Set(skipUnits);
    try {
      const res = await executePlan(
        { ...plan, units: plan.units.filter((u) => !skip.has(u.id)) },
        { journalDir: journalDir(), onProgress: progress, signal: current, trash: (p) => shell.trashItem(p) },
      );
      plans.delete(planId);
      return res;
    } finally {
      busy = false;
      win?.setProgressBar(-1);
    }
  });

  ipcMain.handle(IPC.cancel, () => {
    if (current) current.cancelled = true;
  });

  ipcMain.handle(IPC.history, () => listHistory(journalDir()));

  ipcMain.handle(IPC.undo, async (_e, id: string) => {
    if (busy) throw new Error(L('Ya hay una tarea en curso', 'Another task is already running'));
    if (!/^[\w.-]+$/.test(id)) throw new Error(L('Registro no válido', 'Invalid history entry'));
    busy = true;
    try {
      return await undoJournal(journalDir(), id, progress);
    } finally {
      busy = false;
      win?.setProgressBar(-1);
    }
  });

  ipcMain.handle(IPC.getSettings, () => publicSettings());
  ipcMain.handle(IPC.saveSettings, async (_e, patch: Partial<Settings>) => {
    await saveSettings(patch);
    return publicSettings();
  });
  ipcMain.handle(IPC.setKey, async (_e, provider: AiProviderId, key: string) => {
    if (!(provider in PROVIDERS)) throw new Error(L('Proveedor desconocido', 'Unknown provider'));
    await setKey(provider, key);
    await saveSettings({ ai: { ...(await loadSettings()).ai, enabled: true, provider } });
    return publicSettings();
  });
  ipcMain.handle(IPC.removeKey, async (_e, provider: AiProviderId) => {
    await setKey(provider, '');
    return publicSettings();
  });
  ipcMain.handle(IPC.testAi, async (_e, provider: AiProviderId, model?: string, baseUrl?: string) => {
    const apiKey = await loadKey(provider);
    if (!apiKey && provider !== 'openai') return { ok: false, message: L('Primero pega y guarda una clave', 'Paste and save a key first'), models: [] };
    const r = await testConnection({ provider, apiKey, model: model || undefined, baseUrl: baseUrl || undefined });
    // Se recuerda el modelo que funcionó para no volver a pedir uno retirado al organizar
    if (r.ok && r.model) await saveSettings({ ai: { ...(await loadSettings()).ai, models: { [provider]: r.model } } });
    return r;
  });
  ipcMain.handle(IPC.openPath, async (_e, p: string) => {
    const err = await shell.openPath(p);
    if (err) throw new Error(err);
  });
  ipcMain.handle(IPC.openExternal, async (_e, url: string) => {
    if (ALLOWED_LINKS.includes(url)) await shell.openExternal(url);
  });
}

/**
 * Las peticiones a la IA salen por la red de Chromium en lugar de la de Node. Así usan los certificados
 * y el proxy de Windows, y funcionan aunque un antivirus (Avast, Kaspersky, ESET...) revise las
 * conexiones seguras con su propio certificado, que Node no reconoce.
 */
function useSystemNetwork() {
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
    net.fetch(input instanceof URL ? input.href : input, init)) as typeof fetch;
}

// ---------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const folder = folderFromArgs(argv);
    if (folder) send(IPC.openFolder, folder);
  });
  app.whenReady().then(async () => {
    const settings = await loadSettings();
    applyUi(settings);
    useSystemNetwork();
    registerIpc();
    createWindow(settings);
  });
  app.on('window-all-closed', () => app.quit());
}
