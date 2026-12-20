// API simulada para ver la interfaz en un navegador (npm run dev). Solo existe en desarrollo:
// no entra en la app instalada. Todos los nombres son inventados o de obras de dominio público.
import type { OrganizerApi, PublicSettings } from '../shared/api';
import { DEFAULT_OPTIONS, type HistoryEntry, type Plan, type PlanUnit, type ProgressEvent } from '../engine/types';

const ROOT = 'D:\\Descargas';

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
      title: 'Nosferatu',
      year: 1922,
      destRel: 'Películas\\Nosferatu (1922)',
      ops: [
        op(i++, 'Nosferatu.1922.1080p.BluRay.x264-GRUPO.mkv', 'Películas\\Nosferatu (1922)\\Nosferatu (1922).mkv', 2_400_000_000),
        op(i++, 'Nosferatu.1922.es.srt', 'Películas\\Nosferatu (1922)\\Nosferatu (1922).es.srt', 90_000),
      ],
      unchanged: 0,
    },
    {
      id: 'u2',
      kind: 'movie',
      category: 'peliculas',
      title: 'El Viaje 2',
      year: 2017,
      collection: 'El Viaje (Colección)',
      destRel: 'Películas\\El Viaje (Colección)\\El Viaje 2 (2017)',
      ops: [op(i++, 'El.Viaje.2.2017.WEB-DL.mp4', 'Películas\\El Viaje (Colección)\\El Viaje 2 (2017)\\El Viaje 2 (2017).mp4')],
      unchanged: 0,
    },
    {
      id: 'u3',
      kind: 'series',
      category: 'series',
      title: 'Los Viajeros',
      destRel: 'Series\\Los Viajeros',
      detail: '3 temporadas, 30 episodios',
      ops: Array.from({ length: 10 }, (_, k) =>
        op(
          i++,
          `los viajeros\\temporada 2\\2x${String(k + 1).padStart(2, '0')}.mp4`,
          `Series\\Los Viajeros\\Temporada 2\\Los Viajeros - S02E${String(k + 1).padStart(2, '0')}.mp4`,
          80_000_000,
        ),
      ),
      unchanged: 0,
    },
    {
      id: 'u4',
      kind: 'series',
      category: 'series',
      title: 'Ciudad Norte',
      destRel: 'Series\\Ciudad Norte',
      detail: '1 temporada, 8 episodios',
      missing: 'faltan 2 episodios',
      ops: [
        op(i++, 'Ciudad.Norte.S01E04.El.mercado.mkv', 'Series\\Ciudad Norte\\Ciudad Norte - S01E04 - El mercado.mkv'),
        op(i++, 'Ciudad.Norte.S01E04.El.mercado.es.srt', 'Series\\Ciudad Norte\\Ciudad Norte - S01E04 - El mercado.es.srt', 40_000),
        {
          id: `o${i++}`,
          kind: 'write' as const,
          from: '',
          to: `${ROOT}\\Series\\Ciudad Norte\\Faltan episodios.txt`,
          size: 300,
          content: 'Episodios que faltan de Ciudad Norte\r\n\r\nTemporada 1: S01E03, S01E06\r\n',
        },
      ],
      unchanged: 6,
    },
    {
      id: 'u5',
      kind: 'series',
      category: 'anime',
      title: 'Kaze no Michi',
      destRel: 'Anime\\Kaze no Michi',
      detail: '1 temporada, 12 episodios',
      ops: [
        op(i++, 'kaze no michi\\kaze no michi 07.mp4', 'Anime\\Kaze no Michi\\Kaze no Michi - S01E07.mp4', 120_000_000),
        op(i++, 'kaze no michi\\kaze no michi 08.mp4', 'Anime\\Kaze no Michi\\Kaze no Michi - S01E08.mp4', 120_000_000),
      ],
      unchanged: 0,
    },
    {
      id: 'u6',
      kind: 'series',
      category: 'documentales',
      title: 'Oceanos',
      destRel: 'Documentales\\Oceanos',
      detail: '1 temporada, 4 episodios',
      ops: [op(i++, 'Oceanos.S01E01.720p.WEB.mkv', 'Documentales\\Oceanos\\Oceanos - S01E01.mkv')],
      unchanged: 0,
    },
    {
      id: 'u7',
      kind: 'video',
      category: 'videos',
      title: 'Videos personales y clips',
      destRel: 'Videos',
      ops: [op(i++, 'VID_20260501_181203.mp4', 'Videos\\VID_20260501_181203.mp4', 30_000_000)],
      unchanged: 0,
    },
    {
      id: 'u8',
      kind: 'file-group',
      category: 'documentos',
      title: 'Documentos sueltos',
      destRel: 'Documentos',
      detail: '3 archivos',
      ops: [
        op(i++, 'Factura luz julio 2026.pdf', 'Documentos\\Factura luz julio 2026.pdf', 200_000),
        op(i++, 'presupuesto.xlsx', 'Documentos\\presupuesto.xlsx', 40_000),
        op(i++, 'contrato_alquiler.docx', 'Documentos\\contrato_alquiler.docx', 60_000),
      ],
      unchanged: 0,
    },
    {
      id: 'u9',
      kind: 'duplicate',
      category: 'otros',
      title: 'Duplicados exactos',
      destRel: 'Duplicados',
      detail: '1 copia idéntica (puedes borrarla)',
      ops: [op(i++, 'los viajeros\\2x03 (copia).mp4', 'Duplicados\\2x03 (copia).mp4')],
      unchanged: 0,
    },
    {
      id: 'u10',
      kind: 'junk',
      category: 'otros',
      title: 'Archivos basura del sistema',
      destRel: '',
      detail: '1 archivo (Thumbs.db, desktop.ini...)',
      ops: [{ id: 'oj', kind: 'trash', from: `${ROOT}\\Fotos\\Thumbs.db`, to: '', size: 9000 }],
      unchanged: 0,
    },
  ];
  const ops = units.flatMap((u) => u.ops);
  return {
    id: `plan-${Date.now()}`,
    root: ROOT,
    rootName: 'Descargas',
    createdAt: Date.now(),
    profile: { type: 'mixed' },
    units,
    emptyDirs: [],
    stats: { files: 864, bytes: ops.reduce((a, o) => a + o.size, 0), ops: ops.filter((o) => o.kind !== 'write').length, renamed: ops.length - 2, unchanged: 6, junk: 1, duplicates: 1, notes: ops.filter((o) => o.kind === 'write').length },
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
    recent: [ROOT, 'D:\\Documentos', 'E:\\Fotos'],
    keys: { gemini: 'AIzaSy…ABCD' },
    encrypted: true,
    // En la vista previa del navegador el idioma se elige con ?lang=en
    ui: { theme: 'system', language: new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'es' },
  };
  const history: HistoryEntry[] = [
    { id: 'h1', root: 'D:\\Documentos', createdAt: Date.now() - 86_400_000, ops: 212, undone: false, summary: '212 archivos movidos, 3 arreglados solos' },
    { id: 'h2', root: 'E:\\Fotos', createdAt: Date.now() - 5 * 86_400_000, ops: 1830, undone: true, summary: '1830 archivos movidos' },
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
        emit({ phase: 'scan', current: n, total: 0, message: 'Fotos\\2026' });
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
        emit({ phase: 'execute', current: n, total, message: `archivo ${n}.mp4` });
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
        notes: 2,
        durationMs: 2400,
        cancelled,
        issues: [
          { opId: 'a', status: 'fixed', from: `${ROOT}\\nosferatu.mkv`, to: `${ROOT}\\Películas\\Nosferatu (1922)\\Nosferatu (1922) (2).mkv`, message: 'Ya existía "Nosferatu (1922).mkv"; se guardó como "Nosferatu (1922) (2).mkv"' },
          { opId: 'b', status: 'fixed', from: `${ROOT}\\solo lectura.pdf`, to: `${ROOT}\\Documentos\\solo lectura.pdf`, message: 'Se quitó el atributo de solo lectura' },
          { opId: 'c', status: 'skipped', from: `${ROOT}\\presentacion.pptx`, to: `${ROOT}\\Documentos\\presentacion.pptx`, message: 'El archivo está abierto en otro programa' },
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
      settings = { ...settings, ...patch, options: { ...settings.options, ...patch.options }, ai: { ...settings.ai, ...patch.ai }, ui: { ...settings.ui, ...patch.ui } };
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
      return { ok: true, message: 'Conectado. Prueba: "Nosferatu" (1922)', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] };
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
