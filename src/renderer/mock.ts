// API simulada para ver la interfaz en un navegador (npm run dev). En la app real no se usa.
import type { OrganizerApi, PublicSettings } from '../shared/api';
import { DEFAULT_OPTIONS, type HistoryEntry, type Plan, type PlanUnit, type ProgressEvent } from '../engine/types';

const ROOT = 'F:\\telegram descargas backup';

function op(i: number, from: string, to: string, size = 900_000_000) {
  return { id: `o${i}`, kind: 'move' as const, from: `${ROOT}\\${from}`, to: to ? `${ROOT}\\${to}` : '', size };
}

function samplePlan(): Plan {
  let i = 0;
  const units: PlanUnit[] = [
    {
      id: 'u1',
      kind: 'movie',
      category: 'peliculas',
      title: 'Interstellar',
      year: 2014,
      destRel: 'Películas\\Interstellar (2014)',
      ops: [
        op(i++, 'Películas\\Interstellar.2014.1080p.BluRay.x264-[@cinema_hd].mkv', 'Películas\\Interstellar (2014)\\Interstellar (2014).mkv', 2_400_000_000),
        op(i++, 'Películas\\Interstellar Subs.rar', 'Películas\\Interstellar (2014)\\Interstellar Subs.rar', 90_000),
      ],
      unchanged: 0,
    },
    {
      id: 'u2',
      kind: 'movie',
      category: 'peliculas',
      title: 'Ted',
      year: 2012,
      collection: 'Ted (Colección)',
      destRel: 'Películas\\Ted (Colección)\\Ted (2012)',
      ops: [op(i++, 'Películas\\Ted_2012_LATINO.mp4', 'Películas\\Ted (Colección)\\Ted (2012)\\Ted (2012).mp4')],
      unchanged: 0,
    },
    {
      id: 'u3',
      kind: 'series',
      category: 'series',
      title: 'Adventure Time',
      destRel: 'Series\\Adventure Time',
      detail: '7 temporadas, 211 episodios',
      ops: Array.from({ length: 24 }, (_, k) =>
        op(i++, `Adventure Time\\temp 2\\02x${String(k + 1).padStart(2, '0')}- Episodio - Hora de Aventura Online.mp4`, `Series\\Adventure Time\\Temporada 2\\Adventure Time - S02E${String(k + 1).padStart(2, '0')}.mp4`, 80_000_000),
      ),
      unchanged: 0,
    },
    {
      id: 'u4',
      kind: 'series',
      category: 'series',
      title: 'Blue Mountain State',
      destRel: 'Series\\Blue Mountain State',
      detail: '3 temporadas, 39 episodios',
      ops: [
        op(i++, 'Blue Mountain State S03E12 The Corn Field Part I.mkv', 'Series\\Blue Mountain State\\Temporada 3\\Blue Mountain State - S03E12 - The Corn Field Part I.mkv'),
        op(i++, 'Blue Mountain State S03E12 The Corn Field Part I.es.srt', 'Series\\Blue Mountain State\\Temporada 3\\Blue Mountain State - S03E12 - The Corn Field Part I.es.srt', 40_000),
      ],
      unchanged: 0,
    },
    {
      id: 'u5',
      kind: 'series',
      category: 'anime',
      title: 'Hunter x Hunter',
      destRel: 'Anime\\Hunter x Hunter',
      detail: '1 temporada, 144 episodios',
      ops: [
        op(i++, 'HUNTER -X- HUNTER\\Hunter x Hunter 03.mp4', 'Anime\\Hunter x Hunter\\Hunter x Hunter - S01E003.mp4', 120_000_000),
        op(i++, 'HUNTER -X- HUNTER\\Hunter x Hunter 123.mp4', 'Anime\\Hunter x Hunter\\Hunter x Hunter - S01E123.mp4', 120_000_000),
      ],
      unchanged: 0,
    },
    {
      id: 'u6',
      kind: 'series',
      category: 'anime',
      title: 'Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e',
      destRel: 'Anime\\Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e',
      detail: '1 temporada, 3 episodios',
      ops: [op(i++, 'Youkoso\\Youkoso_Jitsuryoku_Shijou_Shugi_no_Kyoushitsu_e_4th_Season_Episodio (3).mp4', 'Anime\\Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e\\Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e - S04E03.mp4')],
      unchanged: 0,
    },
    {
      id: 'u7',
      kind: 'series',
      category: 'documentales',
      title: 'The Dinosaurs',
      destRel: 'Documentales\\The Dinosaurs',
      detail: '1 temporada, 4 episodios',
      ops: [op(i++, 'The.Dinosaurs.S01E01.720p.WEB.mkv', 'Documentales\\The Dinosaurs\\The Dinosaurs - S01E01.mkv')],
      unchanged: 0,
    },
    {
      id: 'u8',
      kind: 'video',
      category: 'videos',
      title: 'Videos personales',
      destRel: 'Videos',
      ops: [op(i++, 'video_2026-04-17_21-04-55.mp4', 'Videos\\video_2026-04-17_21-04-55.mp4', 30_000_000)],
      unchanged: 0,
    },
    {
      id: 'u9',
      kind: 'duplicate',
      category: 'otros',
      title: 'Copias repetidas',
      destRel: 'Duplicados',
      detail: 'Mismo episodio y mismo tamaño que otro archivo',
      ops: [op(i++, 'Fate strange Fake\\Fate⁄strange Fake Episodio 10  (2).mp4', 'Duplicados\\Fate⁄strange Fake Episodio 10  (2).mp4')],
      unchanged: 0,
    },
    {
      id: 'u10',
      kind: 'junk',
      category: 'otros',
      title: 'Archivos basura',
      destRel: '',
      detail: 'Van a la papelera de reciclaje',
      ops: [{ id: 'oj', kind: 'trash', from: `${ROOT}\\Películas\\Mi amor perdido\\Thumbs.db`, to: '', size: 9000 }],
      unchanged: 0,
    },
  ];
  const ops = units.flatMap((u) => u.ops);
  return {
    id: `plan-${Date.now()}`,
    root: ROOT,
    rootName: 'telegram descargas backup',
    createdAt: Date.now(),
    profile: { type: 'mixed' },
    units,
    emptyDirs: [],
    stats: { files: 864, bytes: ops.reduce((a, o) => a + o.size, 0), ops: ops.length, renamed: ops.length - 1, unchanged: 0, junk: 1, duplicates: 1 },
    warnings: [],
    ai: { provider: 'Google Gemini', model: 'gemini-2.5-flash', improved: 6 },
  };
}

export function createMockApi(): OrganizerApi {
  const listeners = new Set<(e: ProgressEvent) => void>();
  const emit = (e: ProgressEvent) => listeners.forEach((l) => l(e));
  let settings: PublicSettings = {
    options: DEFAULT_OPTIONS,
    autoOrganize: false,
    ai: { enabled: true, provider: 'gemini', models: {} },
    recent: [ROOT, 'D:\\Descargas\\Series', 'E:\\Música vieja'],
    keys: { gemini: 'AIzaSy…x9Q2' },
    encrypted: true,
  };
  const history: HistoryEntry[] = [
    { id: 'h1', root: 'D:\\Descargas\\Series', createdAt: Date.now() - 86_400_000, ops: 212, undone: false, summary: '212 archivos movidos, 3 arreglados solos' },
    { id: 'h2', root: 'E:\\Música vieja', createdAt: Date.now() - 5 * 86_400_000, ops: 1830, undone: true, summary: '1830 archivos movidos' },
  ];
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let cancelled = false;
  return {
    mock: true,
    pickFolder: async () => ROOT,
    pathForFile: () => ROOT,
    analyze: async () => {
      cancelled = false;
      for (let n = 0; n <= 864; n += 48) {
        if (cancelled) throw new Error('Cancelado');
        emit({ phase: 'scan', current: n, total: 0, message: 'Adventure Time\\temp 4' });
        await wait(60);
      }
      emit({ phase: 'ai', current: 30, total: 60, message: 'Consultando Google Gemini...' });
      await wait(600);
      return samplePlan();
    },
    execute: async (_id, skip) => {
      cancelled = false;
      const total = 864 - skip.length * 10;
      for (let n = 0; n <= total; n += 36) {
        if (cancelled) break;
        emit({ phase: 'execute', current: n, total, message: `Hunter x Hunter ${n}.mp4` });
        await wait(50);
      }
      emit({ phase: 'done', current: total, total, message: 'Listo' });
      return {
        journalId: 'demo',
        root: ROOT,
        done: total - 4,
        fixed: 3,
        skipped: 1,
        failed: 0,
        removedDirs: 46,
        durationMs: 2400,
        cancelled,
        issues: [
          { opId: 'a', status: 'fixed', from: `${ROOT}\\matrix.mkv`, to: `${ROOT}\\Películas\\Matrix (1999)\\Matrix (1999) (2).mkv`, message: 'Ya existía "Matrix (1999).mkv"; se guardó como "Matrix (1999) (2).mkv"' },
          { opId: 'b', status: 'fixed', from: `${ROOT}\\solo lectura.mkv`, to: `${ROOT}\\Películas\\X\\X.mkv`, message: 'Se quitó el atributo de solo lectura' },
          { opId: 'c', status: 'skipped', from: `${ROOT}\\abierto en VLC.mkv`, to: `${ROOT}\\Películas\\Y\\Y.mkv`, message: 'El archivo está abierto en otro programa' },
        ],
      };
    },
    cancel: async () => {
      cancelled = true;
    },
    history: async () => history,
    undo: async (id) => {
      const h = history.find((x) => x.id === id);
      if (h) h.undone = true;
      await wait(500);
      return { restored: h?.ops ?? 860, failed: 0, messages: [] };
    },
    getSettings: async () => settings,
    saveSettings: async (patch) => {
      settings = { ...settings, ...patch, options: { ...settings.options, ...patch.options }, ai: { ...settings.ai, ...patch.ai } };
      return settings;
    },
    setKey: async (provider, key) => {
      settings = { ...settings, keys: { ...settings.keys, [provider]: `${key.slice(0, 6)}…${key.slice(-4)}` }, ai: { ...settings.ai, enabled: true, provider } };
      return settings;
    },
    removeKey: async (provider) => {
      const keys = { ...settings.keys };
      delete keys[provider];
      settings = { ...settings, keys };
      return settings;
    },
    testAi: async () => {
      await wait(700);
      return { ok: true, message: 'Conectado. Prueba: "Interstellar" (2014)', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] };
    },
    openPath: async () => {},
    openExternal: async () => {},
    onProgress: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    onOpenFolder: () => () => {},
  };
}
