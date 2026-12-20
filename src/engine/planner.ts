// Planificador: decide a dónde va cada archivo.
//
// Fase 1 (collect): recorre el árbol, clasifica cada archivo y arma "unidades"
//   (películas, series, videos personales, carpetas completas, archivos sueltos).
// Fase 2 (opcional): la IA puede corregir títulos, años, tipo y colecciones.
// Fase 3 (layout): calcula la estructura final y las operaciones de mover/renombrar.

import path from 'path';
import { L } from '../shared/i18n';
import {
  CATEGORIES,
  CATEGORY_ORDER,
  categoryLabel,
  GENERIC_VIDEO_PATTERNS,
  IMAGE_EXT,
  JUNK_NAMES,
  KNOWN_ANIME,
  LANGUAGE_CODES,
  SUBTITLE_EXT,
  VIDEO_EXT,
  categoryForExt,
} from './constants';
import { parseName, parseSeasonFolder } from './parse';
import { bestTitle, keyOf, pad, sanitizeName, wordsKey } from './text';
import type {
  CategoryId,
  DirNode,
  FileEntry,
  OrganizeOptions,
  ParsedName,
  Plan,
  PlanOp,
  PlanUnit,
  RootProfile,
} from './types';

// ---------------------------------------------------------------------------
// Modelo intermedio

interface Ctx {
  dir: DirNode;
  /** Carpetas entre la raíz (o el contenedor de categoría) y el archivo, de arriba a abajo */
  ancestors: DirNode[];
  container?: CategoryId;
}

interface VideoItem {
  file: FileEntry;
  p: ParsedName;
  ctx: Ctx;
  season?: number;
  folderTitle?: string;
  titleDir?: DirNode;
  kind?: 'episode' | 'movie' | 'video';
}

interface Episode {
  item: VideoItem;
  season: number;
  episode?: number;
  episodeEnd?: number;
  label?: string;
  epTitle?: string;
  subtitles: FileEntry[];
  duplicateOf?: Episode;
  /** El número viene de un número suelto (menos fiable que "S01E02") */
  weak: boolean;
}

export interface SeriesUnit {
  kind: 'series';
  id: string;
  key: string;
  title: string;
  titleVotes: Map<string, number>;
  year?: number;
  category: CategoryId;
  episodes: Episode[];
  extras: Array<{ file: FileEntry; season?: number }>;
  dirs: Set<DirNode>;
  animeVotes: number;
  docVotes: number;
  aiTitle?: string;
}

export interface MovieUnit {
  kind: 'movie';
  id: string;
  key: string;
  title: string;
  year?: number;
  category: CategoryId;
  videos: VideoItem[];
  attachments: FileEntry[];
  home?: DirNode;
  collection?: string;
  isSpecial: boolean;
  isDocumentary: boolean;
  inMovieContext: boolean;
}

interface FolderUnit {
  kind: 'folder';
  id: string;
  dir: DirNode;
  category: CategoryId;
  container?: CategoryId;
}

interface LooseUnit {
  kind: 'file';
  id: string;
  file: FileEntry;
  category: CategoryId;
  container?: CategoryId;
}

export interface Collected {
  root: string;
  rootName: string;
  tree: DirNode;
  containers: Map<CategoryId, DirNode>;
  rootHint?: CategoryId;
  movies: MovieUnit[];
  series: SeriesUnit[];
  personalVideos: Array<{ id: string; file: FileEntry; container?: CategoryId }>;
  folders: FolderUnit[];
  loose: LooseUnit[];
  junk: FileEntry[];
  emptyDirs: DirNode[];
  duplicates: Array<{ file: FileEntry; of: string }>;
  warnings: string[];
  /** Avisos "Faltan episodios.txt" que ya había: no se mueven, se actualizan o se borran */
  notes: Array<{ file: FileEntry; dir: DirNode }>;
  /** Texto actual de cada aviso (ruta absoluta -> texto), para no reescribirlo si no cambió */
  noteText: Map<string, string>;
}

/** Corrección sugerida por la IA para una unidad */
export interface AiHint {
  id: string;
  type?: 'movie' | 'series' | 'anime' | 'documentary' | 'show' | 'video';
  title?: string;
  year?: number;
  collection?: string;
}

// ---------------------------------------------------------------------------
// Utilidades

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}${++idCounter}`;

function categoryOfFolderName(name: string): CategoryId | undefined {
  const w = wordsKey(name);
  for (const id of CATEGORY_ORDER) {
    if (CATEGORIES[id].aliases.includes(w)) return id;
  }
  return undefined;
}

function isRomajiWord(w: string): boolean {
  return /^(?:(?:ky|gy|sh|ch|ts|ny|hy|by|py|my|ry|j|[kgsztdnhbpmyrwf])?[aeiou]|n(?![aeiouy])|([kstpc])(?=\1))+$/.test(w);
}

function looksAnime(title: string): boolean {
  const w = ` ${wordsKey(title)} `;
  if (KNOWN_ANIME.some((a) => w.includes(` ${a} `) || w.startsWith(` ${a} `))) return true;
  const words = wordsKey(title)
    .split(' ')
    .filter((x) => x.length >= 2 && !/^\d+$/.test(x));
  if (words.length < 2) return false;
  const romaji = words.filter(isRomajiWord).length;
  return romaji / words.length >= 0.75 && words.some((x) => x.length >= 5 && isRomajiWord(x));
}

function isGenericVideoName(stem: string): boolean {
  return GENERIC_VIDEO_PATTERNS.some((re) => re.test(stem.trim()));
}

function* walkFiles(node: DirNode): Generator<{ file: FileEntry; dir: DirNode }> {
  for (const file of node.files) yield { file, dir: node };
  for (const d of node.dirs) yield* walkFiles(d);
}

function* walkDirs(node: DirNode): Generator<DirNode> {
  yield node;
  for (const d of node.dirs) yield* walkDirs(d);
}

function dominantCategory(dir: DirNode): CategoryId {
  const bytes = new Map<CategoryId, number>();
  const counts = new Map<CategoryId, number>();
  let total = 0;
  for (const { file } of walkFiles(dir)) {
    if (JUNK_NAMES.has(file.name.toLowerCase())) continue;
    const c = categoryForExt(file.ext);
    bytes.set(c, (bytes.get(c) ?? 0) + file.size);
    counts.set(c, (counts.get(c) ?? 0) + 1);
    total++;
  }
  if (total === 0) return 'otros';
  // Si hay muchas fotos y pocos videos, es un álbum de fotos
  const vids = counts.get('videos') ?? 0;
  const imgs = counts.get('imagenes') ?? 0;
  if (vids > 0 && imgs > vids * 2) return 'imagenes';
  let best: CategoryId = 'otros';
  let bestBytes = -1;
  for (const [c, b] of bytes) {
    if (c === 'subtitulos' && bytes.size > 1) continue;
    if (b > bestBytes) {
      best = c;
      bestBytes = b;
    }
  }
  return best;
}

/** Quita de los títulos de episodio el texto repetido en casi todos (el nombre de la web de origen, por ejemplo "Ver Online") */
function cleanEpisodeTitles(eps: Episode[], seriesTitle: string): void {
  const withTitle = eps.filter((e) => e.epTitle);
  const seriesKey = wordsKey(seriesTitle);
  for (const e of withTitle) {
    // El título de la serie repetido dentro del título del episodio
    const wk = wordsKey(e.epTitle!);
    if (wk === seriesKey) e.epTitle = undefined;
  }
  const list = eps.filter((e) => e.epTitle);
  if (list.length >= 3) {
    for (let round = 0; round < 3; round++) {
      const freq = new Map<string, number>();
      const tokenLists = list.map((e) => (e.epTitle ?? '').split(/\s+/).filter(Boolean));
      for (const toks of tokenLists) {
        const seen = new Set<string>();
        const lower = toks.map((t) => wordsKey(t));
        for (let n = 4; n >= 2; n--) {
          for (let i = 0; i + n <= lower.length; i++) {
            const g = lower.slice(i, i + n).join(' ');
            if (g.trim().split(' ').filter(Boolean).length < n) continue;
            if (!seen.has(g)) {
              seen.add(g);
              freq.set(g, (freq.get(g) ?? 0) + 1);
            }
          }
        }
      }
      let bestGram = '';
      for (const [g, c] of freq) {
        if (c >= Math.max(3, Math.ceil(list.length * 0.6)) && g.split(' ').length > bestGram.split(' ').length) {
          bestGram = g;
        }
      }
      if (!bestGram) break;
      const gramWords = bestGram.split(' ');
      for (const e of list) {
        const toks = (e.epTitle ?? '').split(/\s+/).filter(Boolean);
        const lower = toks.map((t) => wordsKey(t));
        for (let i = 0; i + gramWords.length <= lower.length; i++) {
          if (lower.slice(i, i + gramWords.length).join(' ') === bestGram) {
            let rest = toks.slice(i + gramWords.length);
            // "... Ver Online 2" -> también se va el número suelto
            if (rest.length === 1 && /^\d{1,2}$/.test(rest[0])) rest = [];
            const kept = [...toks.slice(0, i), ...rest];
            e.epTitle = kept
              .join(' ')
              .replace(/\s*[-–]\s*$/g, '')
              .replace(/^\s*[-–]\s*/g, '')
              .replace(/\s+-\s+-\s+/g, ' - ')
              .trim();
            break;
          }
        }
      }
    }
  }
  for (const e of eps) {
    if (e.epTitle !== undefined) {
      const t = e.epTitle.replace(/\s*[-–]\s*$/g, '').replace(/^[\s\-–]+/, '').trim();
      e.epTitle = t && /\p{L}/u.test(t) ? t : undefined;
    }
  }
}

// ---------------------------------------------------------------------------
// Fase 1: recolectar

export function collect(root: string, tree: DirNode): Collected {
  idCounter = 0;
  const rootName = path.basename(root) || root;
  const out: Collected = {
    root,
    rootName,
    tree,
    containers: new Map(),
    rootHint: categoryOfFolderName(rootName),
    movies: [],
    series: [],
    personalVideos: [],
    folders: [],
    loose: [],
    junk: [],
    emptyDirs: [],
    duplicates: [],
    notes: [],
    noteText: new Map(),
    warnings: [],
  };

  // Contenedores de categoría ("Películas", "Series", "Música"...) en la raíz
  for (const d of tree.dirs) {
    const cat = categoryOfFolderName(d.name);
    if (cat && !out.containers.has(cat)) out.containers.set(cat, d);
  }
  const containerOf = new Map<DirNode, CategoryId>();
  for (const [cat, d] of out.containers) containerOf.set(d, cat);

  const videos: VideoItem[] = [];
  const mediaFiles: Array<{ file: FileEntry; ctx: Ctx }> = [];
  /** Carpetas de primer nivel (o dentro de un contenedor) que contienen video */
  const mediaTopDirs: Array<{ dir: DirNode; container?: CategoryId }> = [];

  /** Carpetas que solo tienen subtítulos: si ninguno encaja con un episodio o película, se mueven enteras */
  const subtitleDirs = new Map<DirNode, { container?: CategoryId; matched: boolean; loose: LooseUnit[] }>();
  const isSubtitleDir = (d: DirNode) => d.dirs.length === 0 && d.files.length > 0 && d.files.every((f) => SUBTITLE_EXT.has(f.ext));

  const visitLevel = (node: DirNode, container: CategoryId | undefined) => {
    for (const file of node.files) {
      if (JUNK_NAMES.has(file.name.toLowerCase())) {
        out.junk.push(file);
        continue;
      }
      if (file.name.toLowerCase() === MISSING_NOTE_NAME.toLowerCase()) {
        out.notes.push({ file, dir: node });
        continue;
      }
      if (VIDEO_EXT.has(file.ext)) {
        videos.push({ file, p: parseName(file.stem), ctx: { dir: node, ancestors: [], container } });
      } else {
        mediaFiles.push({ file, ctx: { dir: node, ancestors: [], container } });
      }
    }
    for (const d of node.dirs) {
      if (node === tree && containerOf.has(d)) {
        visitLevel(d, containerOf.get(d));
        continue;
      }
      if (d.bundle) {
        out.folders.push({ kind: 'folder', id: nextId('f'), dir: d, category: d.bundle, container });
        continue;
      }
      if (d.totalFiles === 0) {
        out.emptyDirs.push(d);
        continue;
      }
      if (d.hasVideo) {
        mediaTopDirs.push({ dir: d, container });
        decompose(d, [d], container);
      } else if (isSubtitleDir(d)) {
        subtitleDirs.set(d, { container, matched: false, loose: [] });
        decompose(d, [d], container);
      } else {
        const cat = container && container !== 'peliculas' && container !== 'series' ? container : dominantCategory(d);
        out.folders.push({ kind: 'folder', id: nextId('f'), dir: d, category: cat, container });
      }
    }
  };

  const decompose = (node: DirNode, ancestors: DirNode[], container: CategoryId | undefined) => {
    for (const file of node.files) {
      if (JUNK_NAMES.has(file.name.toLowerCase())) {
        out.junk.push(file);
        continue;
      }
      if (file.name.toLowerCase() === MISSING_NOTE_NAME.toLowerCase()) {
        out.notes.push({ file, dir: node });
        continue;
      }
      const ctx: Ctx = { dir: node, ancestors, container };
      if (VIDEO_EXT.has(file.ext)) videos.push({ file, p: parseName(file.stem), ctx });
      else mediaFiles.push({ file, ctx });
    }
    for (const d of node.dirs) {
      if (d.bundle) {
        out.folders.push({ kind: 'folder', id: nextId('f'), dir: d, category: d.bundle, container });
        continue;
      }
      if (d.totalFiles === 0) {
        out.emptyDirs.push(d);
        continue;
      }
      decompose(d, [...ancestors, d], container);
    }
  };

  visitLevel(tree, out.rootHint);

  // ---- Contexto de cada video: temporada y título de la carpeta ----
  for (const v of videos) {
    for (let i = v.ctx.ancestors.length - 1; i >= 0; i--) {
      const a = v.ctx.ancestors[i];
      const sf = parseSeasonFolder(a.name);
      if (sf && v.season === undefined) {
        v.season = sf.season;
        if (sf.title && !v.folderTitle) {
          v.folderTitle = sf.title;
          v.titleDir = a;
        }
        continue;
      }
      if (!v.titleDir) {
        const p = parseName(a.name);
        v.folderTitle = p.title || a.name;
        v.titleDir = a;
      }
    }
  }

  // ---- ¿Episodio, película o video personal? ----
  // 1) Marcadores explícitos
  for (const v of videos) {
    const { p } = v;
    if (p.episode !== undefined || (p.bareEpisodeKeyword && (p.season !== undefined || v.season !== undefined))) {
      v.kind = 'episode';
    } else if (p.season !== undefined && p.part === undefined && !p.year) {
      // "Serie S2" sin episodio: lo decide el grupo
    }
  }
  // 2) Números sueltos agrupados ("Hunter x Hunter 03", "1.mp4", "03 Kaifuku...")
  const numberedGroups = new Map<string, VideoItem[]>();
  for (const v of videos) {
    if (v.kind || !v.p.numbered || v.p.year) continue;
    const t = v.p.numbered.title || v.folderTitle || '';
    const gk = `${v.ctx.dir.rel}::${keyOf(t)}`;
    if (!numberedGroups.has(gk)) numberedGroups.set(gk, []);
    numberedGroups.get(gk)!.push(v);
  }
  for (const group of numberedGroups.values()) {
    const nums = new Set(group.map((g) => g.p.numbered!.number));
    const inSeasonFolder = group.some((g) => g.season !== undefined);
    if (nums.size >= 2 || inSeasonFolder) {
      for (const g of group) g.kind = 'episode';
    }
  }
  // 3) Un número suelto con el mismo título que una serie ya detectada
  const explicitSeriesKeys = new Set(
    videos.filter((v) => v.kind === 'episode' && v.p.title).map((v) => keyOf(v.p.title)),
  );
  for (const v of videos) {
    if (!v.kind && v.p.numbered && !v.p.year && explicitSeriesKeys.has(keyOf(v.p.numbered.title))) {
      v.kind = 'episode';
    }
  }
  // 4) Películas y videos personales
  const videosPerDir = new Map<DirNode, number>();
  for (const v of videos) videosPerDir.set(v.ctx.dir, (videosPerDir.get(v.ctx.dir) ?? 0) + 1);
  for (const v of videos) {
    if (v.kind) continue;
    const { p, file } = v;
    // Contexto de película: carpeta "Películas" o una carpeta con un único video
    const movieContext =
      v.ctx.container === 'peliculas' ||
      out.rootHint === 'peliculas' ||
      (v.ctx.ancestors.length > 0 && (videosPerDir.get(v.ctx.dir) ?? 0) <= 2 && !parseSeasonFolder(v.ctx.dir.name));
    if (isGenericVideoName(file.stem)) v.kind = 'video';
    else if (p.year || p.hasReleaseTags) v.kind = 'movie';
    else if (movieContext && file.size >= 30 * 1024 * 1024) v.kind = 'movie';
    else if (file.size >= 400 * 1024 * 1024) v.kind = 'movie';
    else v.kind = 'video';
  }

  // Carpetas de primer nivel que solo tienen videos personales: se mueven completas
  const consumedDirs = new Set<DirNode>();
  for (const { dir, container } of mediaTopDirs) {
    const inside = videos.filter((v) => v.ctx.ancestors[0] === dir);
    if (inside.length > 0 && inside.every((v) => v.kind === 'video')) {
      consumedDirs.add(dir);
      out.folders.push({ kind: 'folder', id: nextId('f'), dir, category: dominantCategory(dir), container });
    }
  }
  const isConsumed = (ctx: Ctx) => ctx.ancestors.length > 0 && consumedDirs.has(ctx.ancestors[0]);
  const liveVideos = videos.filter((v) => !isConsumed(v.ctx));
  const liveFiles = mediaFiles.filter((m) => !isConsumed(m.ctx));
  out.junk = out.junk.filter((j) => {
    for (const d of consumedDirs) if (j.abs.startsWith(d.abs + path.sep)) return false;
    return true;
  });

  // ---- Series ----
  const episodes = liveVideos.filter((v) => v.kind === 'episode');
  const fileTitleOf = (v: VideoItem) => (v.p.episode !== undefined || v.p.bareEpisodeKeyword ? v.p.title : v.p.numbered?.title ?? v.p.title);
  // Clave dominante por carpeta de título (para "CN" -> "Ciudad Norte")
  const dirKeyVotes = new Map<DirNode, Map<string, number>>();
  const isExplicit = (v: VideoItem) => v.p.episode !== undefined || !!v.p.bareEpisodeKeyword;
  for (const v of episodes) {
    const t = fileTitleOf(v);
    if (!t || !v.titleDir) continue;
    const k = keyOf(t);
    if (!k) continue;
    if (!dirKeyVotes.has(v.titleDir)) dirKeyVotes.set(v.titleDir, new Map());
    const m = dirKeyVotes.get(v.titleDir)!;
    m.set(k, (m.get(k) ?? 0) + (isExplicit(v) ? 3 : 1));
  }
  const dominantKey = (d: DirNode | undefined) => {
    if (!d) return undefined;
    const m = dirKeyVotes.get(d);
    if (!m) return undefined;
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0];
  };

  const seriesByKey = new Map<string, SeriesUnit>();
  for (const v of episodes) {
    const fileTitle = fileTitleOf(v);
    let key = fileTitle ? keyOf(fileTitle) : '';
    let display = fileTitle;
    // Un número suelto dentro de la carpeta de una serie pertenece a esa serie
    const dk = dominantKey(v.titleDir);
    if (!isExplicit(v) && dk && key !== dk) {
      key = dk;
      display = '';
    }
    if (!key) {
      key = dominantKey(v.titleDir) ?? keyOf(v.folderTitle ?? '') ?? '';
      display = v.folderTitle ?? '';
    }
    if (!key) {
      key = keyOf(rootName);
      display = rootName;
    }
    let s = seriesByKey.get(key);
    if (!s) {
      s = {
        kind: 'series',
        id: nextId('s'),
        key,
        title: '',
        titleVotes: new Map(),
        category: 'series',
        episodes: [],
        extras: [],
        dirs: new Set(),
        animeVotes: 0,
        docVotes: 0,
      };
      seriesByKey.set(key, s);
    }
    if (display) s.titleVotes.set(display, (s.titleVotes.get(display) ?? 0) + (fileTitle ? 2 : 1));
    if (v.folderTitle && keyOf(v.folderTitle) === key) {
      s.titleVotes.set(v.folderTitle, (s.titleVotes.get(v.folderTitle) ?? 0) + 1);
    }
    // Una serie ya ordenada conserva el nombre de su carpeta aunque lleguen archivos nuevos escritos de otra forma
    if (v.titleDir && looksOrganized(v)) s.titleVotes.set(v.titleDir.name, (s.titleVotes.get(v.titleDir.name) ?? 0) + 1000);
    if (v.p.animeHint) s.animeVotes++;
    if (v.p.isDocumentary) s.docVotes++;
    // Carpetas que pertenecen a la serie (desde la carpeta del título hacia abajo)
    const startIdx = v.titleDir ? v.ctx.ancestors.indexOf(v.titleDir) : 0;
    for (let i = Math.max(0, startIdx); i < v.ctx.ancestors.length; i++) s.dirs.add(v.ctx.ancestors[i]);

    const p = v.p;
    const ep: Episode = {
      item: v,
      season: p.season ?? v.season ?? 1,
      episode: p.episode ?? p.numbered?.number,
      episodeEnd: p.episodeEnd,
      label: p.episodeLabel,
      epTitle: p.episodeTitle,
      subtitles: [],
      weak: !isExplicit(v),
    };
    s.episodes.push(ep);
  }

  for (const s of seriesByKey.values()) {
    s.title = bestTitle(s.titleVotes) || s.key;
    if (looksAnime(s.title)) s.animeVotes += s.episodes.length;
    if (s.animeVotes > 0 && s.animeVotes >= s.episodes.length * 0.3) s.category = 'anime';
    if (s.docVotes > s.episodes.length / 2) s.category = 'documentales';

    // "Episodio" sin número: si falta el 1 en esa temporada, es el 1
    const bySeason = new Map<number, Episode[]>();
    for (const e of s.episodes) {
      if (!bySeason.has(e.season)) bySeason.set(e.season, []);
      bySeason.get(e.season)!.push(e);
    }
    for (const eps of bySeason.values()) {
      // Números sueltos poco creíbles junto a episodios bien numerados ("1111.mp4" entre "01x02...")
      const strong = eps.filter((e) => !e.weak && e.episode !== undefined);
      if (strong.length >= 2) {
        const maxStrong = Math.max(...strong.map((e) => e.episodeEnd ?? e.episode ?? 0));
        const used = new Set(strong.map((e) => e.episode));
        for (const e of eps) {
          if (e.weak && e.episode !== undefined && (e.episode > maxStrong + 10 || used.has(e.episode))) {
            e.episode = undefined;
          }
        }
      }
      const missing = eps.filter((e) => e.episode === undefined && !e.weak);
      const nums = new Set(eps.filter((e) => e.episode !== undefined).map((e) => e.episode));
      if (missing.length === 1 && nums.size > 0 && !nums.has(1)) missing[0].episode = 1;
      // Duplicados: mismo episodio dos veces
      const seen = new Map<string, Episode>();
      // Lo que ya estaba ordenado es siempre el original; la copia es lo que llega nuevo
      const order = (e: Episode) => (looksOrganized(e.item) ? -1 : (e.item.p.copyIndex ?? 0));
      for (const e of eps.sort((a, b) => order(a) - order(b))) {
        if (e.episode === undefined) continue;
        const k = `${e.episode}-${e.label ?? ''}-${e.episodeEnd ?? ''}`;
        const prev = seen.get(k);
        if (prev && prev.item.file.size === e.item.file.size) e.duplicateOf = prev;
        else if (!prev) seen.set(k, e);
      }
    }
    out.series.push(s);
  }

  // ---- Películas ----
  const movieVideos = liveVideos.filter((v) => v.kind === 'movie');
  const homes = new Map<DirNode, VideoItem[]>();
  const dirIsSeriesOwned = (d: DirNode) => out.series.some((s) => s.dirs.has(d));
  for (const v of movieVideos) {
    // Carpeta propia: la más alta cuyo contenido es solo esta película
    for (const a of v.ctx.ancestors) {
      if (dirIsSeriesOwned(a) || parseSeasonFolder(a.name)) break;
      const inside = liveVideos.filter((x) => x.ctx.ancestors.includes(a) && !x.p.isSample);
      const keys = new Set(inside.map((x) => keyOf(x.p.title)));
      if (inside.every((x) => x.kind === 'movie') && keys.size === 1) {
        if (!homes.has(a)) homes.set(a, []);
        homes.get(a)!.push(v);
        break;
      }
    }
  }
  const homeOf = new Map<VideoItem, DirNode>();
  for (const [d, list] of homes) for (const v of list) homeOf.set(v, d);

  const movieByKey = new Map<string, MovieUnit>();
  for (const v of movieVideos) {
    const home = homeOf.get(v);
    const key = home ? `home:${home.rel}` : `${v.ctx.dir.rel}::${keyOf(v.p.title)}::${v.p.year ?? ''}`;
    let m = movieByKey.get(key);
    if (!m) {
      let title = v.p.title || v.file.stem;
      let year = v.p.year;
      if (home) {
        const hp = parseName(home.name);
        const hk = keyOf(hp.title);
        const vk = keyOf(v.p.title);
        if (hp.title && (hk === vk || hk.includes(vk) || vk.includes(hk) || !vk)) {
          // La carpeta suele tener el nombre "bonito" puesto por el usuario
          title = hp.title.length >= title.length - 2 || !v.p.title ? hp.title : title;
          year = hp.year ?? year;
        }
      }
      m = {
        kind: 'movie',
        id: nextId('m'),
        key,
        title,
        year,
        category: 'peliculas',
        videos: [],
        attachments: [],
        home,
        isSpecial: v.p.isSpecial,
        isDocumentary: v.p.isDocumentary,
        inMovieContext: v.ctx.container === 'peliculas' || out.rootHint === 'peliculas',
      };
      movieByKey.set(key, m);
    }
    m.videos.push(v);
  }
  // Une películas sueltas sin año con la misma película con año en la misma carpeta
  const loneMovies = [...movieByKey.values()].filter((m) => !m.home);
  for (const m of loneMovies) {
    if (m.year) continue;
    const twin = loneMovies.find(
      (o) => o !== m && o.year && keyOf(o.title) === keyOf(m.title) && o.videos[0].ctx.dir === m.videos[0].ctx.dir,
    );
    if (twin) {
      twin.videos.push(...m.videos);
      movieByKey.delete(m.key);
    }
  }
  for (const m of movieByKey.values()) {
    if (m.isDocumentary) m.category = 'documentales';
    else if (m.isSpecial && !m.inMovieContext) m.category = 'shows';
    out.movies.push(m);
  }

  // ---- Archivos que no son video dentro de carpetas multimedia ----
  const homeMovie = new Map<DirNode, MovieUnit>();
  for (const m of out.movies) if (m.home) homeMovie.set(m.home, m);
  const seriesOfDir = (d: DirNode) => out.series.find((s) => s.dirs.has(d));
  const markMatched = (ctx: Ctx) => {
    const sd = ctx.ancestors[0] && subtitleDirs.get(ctx.ancestors[0]);
    if (sd) sd.matched = true;
  };

  for (const { file, ctx } of liveFiles) {
    // 1) Dentro de la carpeta propia de una película
    const home = ctx.ancestors.find((a) => homeMovie.has(a));
    if (home) {
      homeMovie.get(home)!.attachments.push(file);
      continue;
    }
    // 2) Dentro de una carpeta de serie
    const owner = [...ctx.ancestors].reverse().map(seriesOfDir).find(Boolean);
    if (owner) {
      if (SUBTITLE_EXT.has(file.ext)) {
        const sp = parseName(file.stem);
        let seasonCtx: number | undefined;
        for (const a of ctx.ancestors) {
          const sf = parseSeasonFolder(a.name);
          if (sf) seasonCtx = sf.season;
        }
        const season = sp.season ?? seasonCtx ?? 1;
        const epNum = sp.episode ?? sp.numbered?.number;
        const stemL = file.stem.toLowerCase();
        const byName = owner.episodes
          .filter((e) => {
            const v = e.item.file.stem.toLowerCase();
            return !e.duplicateOf && (stemL === v || stemL.startsWith(`${v}.`));
          })
          .sort((a, b) => b.item.file.stem.length - a.item.file.stem.length)[0];
        const sameEp = owner.episodes.filter(
          (e) => epNum !== undefined && e.season === season && e.episode === epNum && !e.duplicateOf,
        );
        const target =
          byName ?? sameEp.find((e) => (e.label ?? '') === (sp.episodeLabel ?? '')) ?? sameEp.find((e) => !e.label);
        if (target) {
          target.subtitles.push(file);
          continue;
        }
      }
      let season: number | undefined;
      const sf = parseSeasonFolder(ctx.dir.name);
      if (sf) season = sf.season;
      owner.extras.push({ file, season });
      continue;
    }
    // 3) Junto a una película suelta en la misma carpeta (subtítulos, carátulas, .rar de subs)
    const fp = parseName(file.stem);
    const fk = keyOf(fp.title);
    const sameDir = out.movies.filter((m) => !m.home && m.videos.some((v) => v.ctx.dir === ctx.dir));
    const match =
      sameDir.find((m) => m.videos.some((v) => file.stem.toLowerCase().startsWith(v.file.stem.toLowerCase()))) ??
      sameDir.find(
        (m) =>
          fk &&
          fk === keyOf(m.title) &&
          (!fp.year || !m.year || fp.year === m.year),
      ) ??
      sameDir.find((m) => fk && fk.length >= 4 && keyOf(m.title).replace(/\s/g, '') === fk.replace(/\s/g, ''));
    if (match) {
      match.attachments.push(file);
      continue;
    }
    // 3b) Subtítulo de un episodio o una película del plan, aunque esté en otra carpeta (suelto o ya ordenado)
    if (SUBTITLE_EXT.has(file.ext)) {
      const dirP = ctx.ancestors.length ? parseName(ctx.dir.name) : undefined;
      const epNum = fp.episode ?? fp.numbered?.number;
      if (epNum !== undefined) {
        const sk = keyOf(fp.title || fp.numbered?.title || dirP?.title || '');
        const season = fp.season ?? dirP?.season ?? 1;
        const series = sk ? out.series.find((s) => s.key === sk || keyOf(s.title) === sk) : undefined;
        const candidates = series?.episodes.filter((e) => e.season === season && e.episode === epNum && !e.duplicateOf) ?? [];
        const ep = candidates.find((e) => (e.label ?? '') === (fp.episodeLabel ?? '')) ?? candidates.find((e) => !e.label);
        if (ep) {
          ep.subtitles.push(file);
          markMatched(ctx);
          continue;
        }
      } else if (fk) {
        const cands = out.movies.filter((m) => keyOf(m.title) === fk && (!fp.year || !m.year || fp.year === m.year));
        const movie = cands.length === 1 ? cands[0] : cands.find((m) => fp.year !== undefined && m.year === fp.year);
        if (movie) {
          movie.attachments.push(file);
          markMatched(ctx);
          continue;
        }
      }
    }
    // 4) Archivo suelto
    const looseItem: LooseUnit = {
      kind: 'file',
      id: nextId('l'),
      file,
      category: categoryForExt(file.ext),
      container: ctx.container,
    };
    out.loose.push(looseItem);
    const sd = ctx.ancestors[0] && subtitleDirs.get(ctx.ancestors[0]);
    if (sd) sd.loose.push(looseItem);
  }
  // Carpetas de subtítulos en las que nada encajó: se mueven enteras, como antes
  for (const [dir, sd] of subtitleDirs) {
    if (sd.matched) continue;
    for (const l of sd.loose) out.loose.splice(out.loose.indexOf(l), 1);
    const cat = sd.container && sd.container !== 'peliculas' && sd.container !== 'series' ? sd.container : dominantCategory(dir);
    out.folders.push({ kind: 'folder', id: nextId('f'), dir, category: cat, container: sd.container });
  }

  // Videos personales
  for (const v of liveVideos.filter((x) => x.kind === 'video')) {
    out.personalVideos.push({ id: nextId('v'), file: v.file, container: v.ctx.container });
  }

  // Episodios duplicados
  for (const s of out.series) {
    for (const e of s.episodes) {
      if (e.duplicateOf) out.duplicates.push({ file: e.item.file, of: e.duplicateOf.item.file.name });
    }
    s.episodes = s.episodes.filter((e) => !e.duplicateOf);
  }

  // Carpetas vacías dentro de carpetas multimedia
  for (const { dir } of mediaTopDirs) {
    if (consumedDirs.has(dir)) continue;
    for (const d of walkDirs(dir)) if (d !== dir && d.totalFiles === 0) out.emptyDirs.push(d);
  }

  return out;
}

// ---------------------------------------------------------------------------
// Fase 2: aplicar sugerencias de la IA

export function applyAiHints(c: Collected, hints: AiHint[]): number {
  let improved = 0;
  const byId = new Map(hints.map((h) => [h.id, h]));
  for (const m of c.movies) {
    const h = byId.get(m.id);
    if (!h) continue;
    let changed = false;
    if (h.title && h.title.trim() && h.title !== m.title) {
      m.title = h.title.trim();
      changed = true;
    }
    if (h.year && h.year > 1880 && h.year < 2100 && h.year !== m.year) {
      m.year = h.year;
      changed = true;
    }
    if (h.collection && h.collection.trim()) {
      m.collection = h.collection.trim();
      changed = true;
    }
    if (h.type === 'documentary') m.category = 'documentales';
    else if (h.type === 'show' && !m.inMovieContext) m.category = 'shows';
    else if (h.type === 'video') {
      m.category = 'videos';
      changed = true;
    }
    if (changed) improved++;
  }
  for (const s of c.series) {
    const h = byId.get(s.id);
    if (!h) continue;
    let changed = false;
    if (h.title && h.title.trim() && h.title !== s.title && !s.episodes.some((e) => looksOrganized(e.item))) {
      s.title = h.title.trim();
      s.aiTitle = s.title;
      changed = true;
    }
    if (h.type === 'anime' && s.category !== 'anime') {
      s.category = 'anime';
      changed = true;
    } else if (h.type === 'series' && s.category === 'anime') {
      s.category = 'series';
      changed = true;
    } else if (h.type === 'documentary' && s.category !== 'documentales') {
      s.category = 'documentales';
      changed = true;
    } else if (h.type === 'show' && s.category !== 'shows') {
      s.category = 'shows';
      changed = true;
    }
    if (changed) improved++;
  }
  // Series que la IA unió bajo el mismo título
  const byTitle = new Map<string, SeriesUnit>();
  for (const s of [...c.series]) {
    const k = keyOf(s.title);
    const prev = byTitle.get(k);
    if (prev) {
      prev.episodes.push(...s.episodes);
      prev.extras.push(...s.extras);
      for (const d of s.dirs) prev.dirs.add(d);
      c.series.splice(c.series.indexOf(s), 1);
    } else byTitle.set(k, s);
  }
  return improved;
}

/** Datos compactos que se envían a la IA (solo nombres, nunca contenido de archivos) */
export function aiCandidates(c: Collected): Array<{ id: string; kind: string; guess: string; year?: number; files: string[]; folder?: string }> {
  const list: Array<{ id: string; kind: string; guess: string; year?: number; files: string[]; folder?: string }> = [];
  for (const m of c.movies) {
    list.push({
      id: m.id,
      kind: 'movie',
      guess: m.title,
      year: m.year,
      files: m.videos.slice(0, 2).map((v) => v.file.name),
      folder: m.home?.name,
    });
  }
  for (const s of c.series) {
    list.push({
      id: s.id,
      kind: s.category === 'anime' ? 'anime' : 'series',
      guess: s.title,
      files: s.episodes.slice(0, 3).map((e) => e.item.file.name),
      folder: [...s.dirs][0]?.name,
    });
  }
  return list;
}

// ---------------------------------------------------------------------------
// Fase 3: estructura final

function detectProfile(c: Collected): RootProfile {
  if (c.rootHint) {
    const single =
      (c.rootHint === 'peliculas' && c.movies.length === 1) ||
      ((c.rootHint === 'series' || c.rootHint === 'anime') && c.series.length === 1);
    return { type: 'dedicated', category: c.rootHint, single: single && c.containers.size === 0 };
  }
  if (c.containers.size > 0) return { type: 'mixed' };
  const counts = new Map<CategoryId, number>();
  const add = (cat: CategoryId, n = 1) => counts.set(cat, (counts.get(cat) ?? 0) + n);
  for (const m of c.movies) add(m.category);
  for (const s of c.series) add(s.category);
  for (const _ of c.personalVideos) add('videos');
  for (const f of c.folders) add(f.category);
  for (const l of c.loose) add(l.category === 'subtitulos' ? 'otros' : l.category, 0.5);
  let total = 0;
  for (const n of counts.values()) total += n;
  if (total === 0) return { type: 'mixed' };
  let best: CategoryId = 'otros';
  let bestN = 0;
  for (const [cat, n] of counts) {
    if (n > bestN) {
      best = cat;
      bestN = n;
    }
  }
  if (bestN / total >= 0.8) {
    // Una sola serie o película: la raíz es su carpeta
    const singleSeries = (best === 'series' || best === 'anime' || best === 'documentales') && c.series.length === 1 && c.movies.length === 0;
    const singleMovie = best === 'peliculas' && c.movies.length === 1 && c.series.length === 0;
    return { type: 'dedicated', category: best, single: singleMovie || singleSeries };
  }
  return { type: 'mixed' };
}

/** El video ya tiene el nombre que le da este programa dentro de la carpeta de su serie ("Serie/Temporada 1/Serie - S01E01") */
function looksOrganized(v: VideoItem): boolean {
  const t = v.titleDir?.name;
  if (!t) return false;
  const stem = v.file.stem;
  return stem.toLowerCase().startsWith(t.toLowerCase()) && /^ - S\d{2,}E\d/i.test(stem.slice(t.length));
}

/** Carpeta de un archivo, relativa a la raíz y con "/" */
function relDirOf(f: FileEntry): string {
  const i = f.rel.lastIndexOf('/');
  return i < 0 ? '' : f.rel.slice(0, i);
}

const sameRel = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * El archivo ya está en la carpeta que le toca y su nombre empieza por el que le daríamos:
 * se deja tal cual, para no renumerar versiones ni subtítulos de algo que ya estaba ordenado.
 */
function keepsName(file: FileEntry, dir: string, prefix: string, rest: RegExp): boolean {
  if (!sameRel(relDirOf(file), dir)) return false;
  if (!file.stem.toLowerCase().startsWith(prefix.toLowerCase())) return false;
  return rest.test(file.stem.slice(prefix.length));
}

/** Lo que puede seguir al nombre del video en un subtítulo: ".es", ".es.2", ".2" */
const SUB_REST = /^(?:\.([a-z]{2,3}(?:-[a-z0-9]{2,3})?))?(?:\.(\d{1,2}))?$/i;
/** Lo que puede seguir al código de un episodio: nada, " - Título", " (versión 2)" */
const EPISODE_REST = /^(?:$|\s)/;
/** Lo que puede seguir al nombre de una película: nada, " - Parte 1", " - Versión 2", " - 1080p" */
const MOVIE_REST = /^(?:$| - )/;

export const MISSING_NOTE_NAME = 'Faltan episodios.txt';

interface Gap {
  season: number;
  /** Falta la temporada entera */
  whole: boolean;
  /** Episodios que faltan, en tramos [desde, hasta] */
  ranges: Array<[number, number]>;
}

/**
 * Episodios que faltan: en cada temporada, del 1 al último que hay; y temporadas enteras que faltan
 * antes de la última. No cuenta especiales (temporada 0) ni episodios intermedios como el 7.5.
 */
function missingEpisodes(eps: Episode[]): Gap[] {
  const bySeason = new Map<number, Set<number>>();
  for (const e of eps) {
    if (e.duplicateOf || e.episode === undefined || e.season < 1 || e.label) continue;
    const set = bySeason.get(e.season) ?? new Set<number>();
    const end = Math.max(e.episode, e.episodeEnd ?? e.episode);
    for (let n = e.episode; n <= end; n++) set.add(n);
    bySeason.set(e.season, set);
  }
  if (!bySeason.size) return [];
  const gaps: Gap[] = [];
  const lastSeason = Math.max(...bySeason.keys());
  for (let season = 1; season <= lastSeason; season++) {
    const have = bySeason.get(season);
    if (!have) {
      gaps.push({ season, whole: true, ranges: [] });
      continue;
    }
    const ranges: Array<[number, number]> = [];
    const last = Math.max(...have);
    for (let n = 1; n <= last; n++) {
      if (have.has(n)) continue;
      const prev = ranges[ranges.length - 1];
      if (prev && prev[1] === n - 1) prev[1] = n;
      else ranges.push([n, n]);
    }
    if (ranges.length) gaps.push({ season, whole: false, ranges });
  }
  return gaps;
}

function missingNoteText(title: string, gaps: Gap[], widthOf: Map<number, number>): string {
  const code = (season: number, n: number) => `S${pad(season, 2)}E${pad(n, widthOf.get(season) ?? 2)}`;
  const lines = [L(`Episodios que faltan de ${title}`, `Missing episodes of ${title}`), ''];
  for (const g of gaps) {
    const label = L(`Temporada ${g.season}`, `Season ${g.season}`);
    if (g.whole) {
      lines.push(`${label}: ${L('toda la temporada', 'the whole season')}`);
      continue;
    }
    const parts = g.ranges.map(([a, b]) => {
      if (a === b) return code(g.season, a);
      if (b === a + 1) return `${code(g.season, a)}, ${code(g.season, b)}`;
      return `${code(g.season, a)} ${L('a', 'to')} ${code(g.season, b)}`;
    });
    lines.push(`${label}: ${parts.join(', ')}`);
  }
  lines.push(
    '',
    L(
      'Sortify cuenta del episodio 1 al último que tienes de cada temporada. Si una temporada tiene más episodios (por ejemplo, porque sigue en emisión), esos no salen aquí.',
      'Sortify counts from episode 1 to the last one you have in each season. If a season has more episodes (because it is still airing, for example), those are not listed here.',
    ),
    L(
      'Esta nota se actualiza cada vez que ordenas la carpeta y se borra sola cuando ya no falta nada.',
      'This note is updated every time you sort the folder and removes itself once nothing is missing.',
    ),
  );
  return `${lines.join('\r\n')}\r\n`;
}

interface LayoutCtx {
  c: Collected;
  options: OrganizeOptions;
  profile: RootProfile;
  used: Map<string, string>;
  ops: number;
}

function joinRel(...parts: Array<string | undefined>): string {
  return parts.filter((p) => p !== undefined && p !== '').join('/');
}

function catBase(lc: LayoutCtx, cat: CategoryId): string {
  const { profile, c } = lc;
  if (profile.type === 'dedicated' && profile.category === cat) return '';
  const existing = c.containers.get(cat);
  if (existing) return existing.name;
  return CATEGORIES[cat].folder;
}

function effectiveCategory(lc: LayoutCtx, cat: CategoryId): CategoryId {
  if (cat === 'anime' && !lc.options.separateAnime) return 'series';
  // En una carpeta de películas, los especiales y documentales se quedan como películas
  if (lc.profile.type === 'dedicated' && lc.profile.category === 'peliculas' && (cat === 'shows' || cat === 'documentales'))
    return 'peliculas';
  return cat;
}

/** Reserva un destino único (sin chocar con otro archivo del plan) */
function reserve(lc: LayoutCtx, destRel: string, from: string): string {
  let candidate = destRel;
  const ext = path.posix.extname(destRel);
  const base = destRel.slice(0, destRel.length - ext.length);
  let i = 2;
  while (lc.used.has(candidate.toLowerCase()) && lc.used.get(candidate.toLowerCase()) !== from) {
    candidate = `${base} (${i})${ext}`;
    i++;
  }
  lc.used.set(candidate.toLowerCase(), from);
  return candidate;
}

function makeOp(lc: LayoutCtx, unit: PlanUnit, file: FileEntry, destRel: string, note?: string): void {
  const finalRel = reserve(lc, destRel, file.abs);
  const to = path.join(lc.c.root, ...finalRel.split('/'));
  if (to === file.abs) {
    unit.unchanged++;
    return;
  }
  unit.ops.push({ id: `o${++lc.ops}`, kind: 'move', from: file.abs, to, size: file.size, note });
}

/**
 * Nombres para los subtítulos de un video: "Base.es.srt", "Base.es.2.srt", "Base.srt".
 * Los que ya están junto al video con un nombre válido se quedan como están (van primero)
 * y los nuevos toman el siguiente número libre de su idioma.
 */
function subtitleNames(base: string, subs: FileEntry[], dir?: string): Array<{ file: FileEntry; name: string }> {
  const kept: Array<{ file: FileEntry; name: string }> = [];
  const fresh: FileEntry[] = [];
  const taken = new Map<string, Set<number>>();
  const takenFor = (tag: string) => {
    let set = taken.get(tag);
    if (!set) taken.set(tag, (set = new Set()));
    return set;
  };
  for (const s of subs) {
    if (dir !== undefined && sameRel(relDirOf(s), dir) && s.stem.toLowerCase().startsWith(base.toLowerCase())) {
      const m = SUB_REST.exec(s.stem.slice(base.length));
      if (m) {
        const tag = m[1] ? (LANGUAGE_CODES[m[1].toLowerCase()] ?? m[1].toLowerCase()) : '';
        const n = m[2] ? Number(m[2]) : 1;
        if (!takenFor(tag).has(n)) {
          takenFor(tag).add(n);
          kept.push({ file: s, name: s.name });
          continue;
        }
      }
    }
    fresh.push(s);
  }
  const result = [...kept];
  for (const s of fresh) {
    const tag = parseName(s.stem).language ?? '';
    const used = takenFor(tag);
    let n = 1;
    while (used.has(n)) n++;
    used.add(n);
    let name = base;
    if (tag) name += `.${tag}`;
    if (n > 1) name += `.${n}`;
    result.push({ file: s, name: `${name}.${s.ext}` });
  }
  return result;
}

function detectCollections(lc: LayoutCtx): void {
  if (!lc.options.collections) return;
  const movies = lc.c.movies.filter((m) => m.category === 'peliculas' && !m.collection);
  const groups = new Map<string, { base: string; list: MovieUnit[] }>();
  for (const m of movies) {
    const t = m.title.trim();
    const mm = /^(.*?\S)\s+(\d{1,2}|II|III|IV|V|VI)(?:\s|$)/.exec(t);
    const base = mm && mm[1].replace(/[\s:-]+$/, '').length >= 2 ? mm[1].replace(/[\s:-]+$/, '') : t;
    const k = keyOf(base);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, { base, list: [] });
    const g = groups.get(k)!;
    g.list.push(m);
    if (!mm) g.base = t; // la película "base" da el nombre a la colección
  }
  for (const g of groups.values()) {
    if (g.list.length < 2) continue;
    const hasSequel = g.list.some((m) => keyOf(m.title) !== keyOf(g.base));
    if (!hasSequel) continue;
    for (const m of g.list) m.collection = g.base;
  }
  // Colecciones sugeridas por la IA: solo si hay al menos 2 películas
  const counts = new Map<string, number>();
  for (const m of lc.c.movies) if (m.collection) counts.set(keyOf(m.collection), (counts.get(keyOf(m.collection)) ?? 0) + 1);
  for (const m of lc.c.movies) if (m.collection && (counts.get(keyOf(m.collection)) ?? 0) < 2) m.collection = undefined;
}

function prefixGroups(files: FileEntry[]): Map<FileEntry, string> {
  const result = new Map<FileEntry, string>();
  const GENERIC = new Set(['img', 'dsc', 'dscn', 'pxl', 'vid', 'mov', 'dcim', 'photo', 'image', 'imagen', 'foto', 'file', 'archivo', 'documento', 'document', 'scan', 'new', 'nuevo', 'copia', 'copy']);
  const words = (f: FileEntry) =>
    f.stem
      .replace(/[_.]+/g, ' ')
      .replace(/\(\d+\)/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !/^\d+$/.test(w) && !/^\d[\d-]+$/.test(w));
  const byFirst = new Map<string, FileEntry[]>();
  for (const f of files) {
    const w = words(f);
    if (!w.length) continue;
    const k = wordsKey(w[0]);
    if (!k || GENERIC.has(k) || k.length < 3) continue;
    if (!byFirst.has(k)) byFirst.set(k, []);
    byFirst.get(k)!.push(f);
  }
  for (const list of byFirst.values()) {
    if (list.length < 3) continue;
    const wl = list.map(words);
    const common: string[] = [];
    for (let i = 0; ; i++) {
      const w0 = wl[0][i];
      if (!w0) break;
      if (wl.every((w) => w[i] && wordsKey(w[i]) === wordsKey(w0))) common.push(w0);
      else break;
    }
    const name = sanitizeName(common.join(' ').replace(/[-–\s]+$/, ''));
    if (name.length >= 3) for (const f of list) result.set(f, name);
  }
  return result;
}

export function layout(c: Collected, options: OrganizeOptions): Plan {
  const profile = detectProfile(c);
  const lc: LayoutCtx = { c, options, profile, used: new Map(), ops: 0 };
  const units: PlanUnit[] = [];
  const single = profile.type === 'dedicated' && profile.single;

  detectCollections(lc);

  // ---- Películas ----
  for (const m of c.movies) {
    const cat = effectiveCategory(lc, m.category);
    const title = sanitizeName(m.title, 120);
    const base = m.year ? `${title} (${m.year})` : title;
    const movieDir =
      single && profile.category === cat
        ? ''
        : joinRel(catBase(lc, cat), m.collection ? sanitizeName(`${m.collection} (Colección)`) : undefined, base);
    const unit: PlanUnit = {
      id: m.id,
      kind: cat === 'videos' ? 'video' : 'movie',
      category: cat,
      title: m.title,
      year: m.year,
      collection: m.collection,
      destRel: movieDir,
      ops: [],
      unchanged: 0,
      samples: m.videos.map((v) => v.file.name),
    };
    const mains = m.videos.filter((v) => !v.p.isSample);
    const samples = m.videos.filter((v) => v.p.isSample);
    const parts = new Set(mains.map((v) => v.p.part).filter((x) => x !== undefined));
    const qualities = new Set(mains.map((v) => v.p.quality ?? ''));
    const keptMains = mains.filter((v) => keepsName(v.file, movieDir, base, MOVIE_REST));
    for (const v of keptMains) makeOp(lc, unit, v.file, v.file.rel);
    const newMains = mains.filter((v) => !keptMains.includes(v));
    newMains.forEach((v, i) => {
      let name = base;
      if (v.p.part !== undefined && parts.size > 1) name += ` - Parte ${v.p.part}`;
      else if (keptMains.length) {
        // Ya había una copia ordenada: la nueva es otra versión
        let n = 2;
        while (lc.used.has(joinRel(movieDir, `${base} - Versión ${n}.${v.file.ext}`).toLowerCase())) n++;
        name += ` - Versión ${n}`;
      } else if (mains.length > 1 && parts.size <= 1) {
        name += qualities.size === mains.length && v.p.quality ? ` - ${v.p.quality}` : i > 0 ? ` - Versión ${i + 1}` : '';
      }
      makeOp(lc, unit, v.file, joinRel(movieDir, `${name}.${v.file.ext}`));
    });
    for (const s of samples) makeOp(lc, unit, s.file, joinRel(movieDir, `${base} - Muestra.${s.file.ext}`));
    const mainBase = mains.length === 1 ? base : `${base}${parts.size > 1 ? ' - Parte 1' : ''}`;
    const subs = m.attachments.filter((a) => SUBTITLE_EXT.has(a.ext));
    for (const s of subtitleNames(mainBase, subs, movieDir)) makeOp(lc, unit, s.file, joinRel(movieDir, s.name));
    const images = m.attachments.filter((a) => IMAGE_EXT.has(a.ext));
    for (const img of images) {
      const name = images.length === 1 ? `poster.${img.ext}` : `${sanitizeName(img.stem)}.${img.ext}`;
      makeOp(lc, unit, img, joinRel(movieDir, name));
    }
    for (const other of m.attachments.filter((a) => !SUBTITLE_EXT.has(a.ext) && !IMAGE_EXT.has(a.ext))) {
      makeOp(lc, unit, other, joinRel(movieDir, `${sanitizeName(other.stem)}${other.ext ? `.${other.ext}` : ''}`));
    }
    const n = m.videos.length;
    const extras = m.attachments.length;
    unit.detail = [
      m.year ? '' : L('Sin año', 'No year'),
      n > 1 ? L(`${n} partes o versiones`, `${n} parts or versions`) : '',
      extras ? L(`${extras} extra${extras > 1 ? 's' : ''} (subtítulos, portada...)`, `${extras} extra${extras > 1 ? 's' : ''} (subtitles, poster...)`) : '',
    ]
      .filter(Boolean)
      .join(', ') || undefined;
    units.push(unit);
  }

  // ---- Series ----
  for (const s of c.series) {
    const cat = effectiveCategory(lc, s.category);
    const title = sanitizeName(s.title, 120);
    const seriesDir = single && profile.category === cat ? '' : joinRel(catBase(lc, cat), title);
    const seasons = new Set(s.episodes.map((e) => e.season));
    // Si la serie ya estaba ordenada en carpetas "Temporada N", se siguen usando aunque llegue una sola temporada
    const hadSeasonFolders = s.episodes.some((e) => {
      const d = relDirOf(e.item.file);
      const i = d.lastIndexOf('/');
      return sameRel(i < 0 ? '' : d.slice(0, i), seriesDir) && /^(?:temporada \d+|especiales)$/i.test(d.slice(i + 1));
    });
    const useSeasonFolders = options.seasonFolders === 'always' || seasons.size > 1 || hadSeasonFolders;
    const widthOf = new Map<number, number>();
    for (const e of s.episodes) {
      const n = e.episodeEnd ?? e.episode ?? 0;
      widthOf.set(e.season, Math.max(widthOf.get(e.season) ?? 2, n >= 100 ? 3 : 2));
    }
    if (options.episodeTitles) cleanEpisodeTitles(s.episodes, s.title);
    const seasonDir = (n: number | undefined) =>
      useSeasonFolders && n !== undefined ? (n === 0 ? 'Especiales' : `Temporada ${n}`) : '';

    const unit: PlanUnit = {
      id: s.id,
      kind: 'series',
      category: cat,
      title: s.title,
      destRel: seriesDir,
      ops: [],
      unchanged: 0,
      samples: s.episodes.slice(0, 3).map((e) => e.item.file.name),
    };
    const sorted = [...s.episodes].sort(
      (a, b) => a.season - b.season || (a.episode ?? 9999) - (b.episode ?? 9999) || a.item.file.name.localeCompare(b.item.file.name),
    );
    const codeOf = (e: Episode) => {
      const width = widthOf.get(e.season) ?? 2;
      const num = e.label ? e.label.replace(/^(\d+)/, (d) => pad(Number(d), width)) : pad(e.episode ?? 0, width);
      let code = `S${pad(e.season, 2)}E${num}`;
      if (e.episodeEnd && e.episodeEnd !== e.episode) code += `-E${pad(e.episodeEnd, width)}`;
      return code;
    };
    // 1) Episodios que ya están en su sitio con su nombre: no se tocan, ni ellos ni sus subtítulos.
    //    Así una serie ya ordenada solo recibe lo nuevo, sin renumerar versiones ni subtítulos.
    const versionsTaken = new Map<string, Set<number>>();
    const kept = new Set<Episode>();
    for (const e of sorted) {
      if (e.episode === undefined) continue;
      const code = codeOf(e);
      const dir = joinRel(seriesDir, seasonDir(e.season));
      if (!keepsName(e.item.file, dir, `${title} - ${code}`, EPISODE_REST)) continue;
      const v = Number(/\((?:versi[oó]n|version)\s*(\d{1,2})\)\s*$/iu.exec(e.item.file.stem)?.[1] ?? 1);
      const taken = versionsTaken.get(code) ?? new Set<number>();
      taken.add(v);
      versionsTaken.set(code, taken);
      kept.add(e);
      makeOp(lc, unit, e.item.file, e.item.file.rel);
      for (const sub of subtitleNames(e.item.file.stem, e.subtitles, dir)) makeOp(lc, unit, sub.file, joinRel(dir, sub.name));
    }
    // 2) Lo nuevo (o lo que estaba mal puesto) toma su nombre y la siguiente versión libre
    for (const e of sorted) {
      if (kept.has(e)) continue;
      const dir = joinRel(seriesDir, seasonDir(e.season));
      let epBase: string;
      if (e.episode === undefined) {
        epBase = sanitizeName(e.item.file.stem);
      } else {
        const code = codeOf(e);
        epBase = `${title} - ${code}`;
        const taken = versionsTaken.get(code) ?? new Set<number>();
        let n = 1;
        while (taken.has(n)) n++;
        taken.add(n);
        versionsTaken.set(code, taken);
        if (options.episodeTitles && e.epTitle) epBase += ` - ${sanitizeName(e.epTitle, 80)}`;
        if (n > 1) epBase += ` (versión ${n})`;
      }
      makeOp(lc, unit, e.item.file, joinRel(dir, `${epBase}.${e.item.file.ext}`));
      for (const sub of subtitleNames(epBase, e.subtitles, dir)) makeOp(lc, unit, sub.file, joinRel(dir, sub.name));
    }
    const docExtras = s.extras.filter((x) => !IMAGE_EXT.has(x.file.ext) && !SUBTITLE_EXT.has(x.file.ext));
    for (const x of s.extras) {
      // Imágenes y subtítulos sueltos junto a la serie; el resto (PDF, txt, rar...) en "Extras"
      const intoExtras = docExtras.length >= 2 && docExtras.includes(x);
      const dir = joinRel(seriesDir, intoExtras ? 'Extras' : seasonDir(x.season));
      makeOp(lc, unit, x.file, joinRel(dir, `${sanitizeName(x.file.stem)}${x.file.ext ? `.${x.file.ext}` : ''}`));
    }
    if (options.missingEpisodesNote) {
      const noteRel = joinRel(seriesDir, MISSING_NOTE_NAME);
      const noteAbs = path.join(c.root, ...noteRel.split('/'));
      const gaps = missingEpisodes(s.episodes);
      const text = gaps.length ? missingNoteText(title, gaps, widthOf) : undefined;
      const current = c.notes.find((n) => sameRel(n.file.rel, noteRel));
      const write = (to: string, content?: string) =>
        unit.ops.push({ id: `o${++lc.ops}`, kind: 'write', from: '', to, size: content ? Buffer.byteLength(content) : 0, content });
      if (text !== undefined && (!current || c.noteText.get(current.file.abs) !== text)) write(noteAbs, text);
      else if (text === undefined && current) write(noteAbs);
      // Un aviso que quedó en otra carpeta de la misma serie (antes de reordenarla) sobra
      for (const n of c.notes) if (n !== current && s.dirs.has(n.dir)) write(n.file.abs);
      if (gaps.length) {
        const count = gaps.reduce((a, g) => a + (g.whole ? 0 : g.ranges.reduce((x, [p, q]) => x + q - p + 1, 0)), 0);
        const whole = gaps.filter((g) => g.whole).length;
        unit.missing = [
          count ? L(`falta${count === 1 ? '' : 'n'} ${count} episodio${count === 1 ? '' : 's'}`, `${count} episode${count === 1 ? '' : 's'} missing`) : '',
          whole ? L(`falta${whole === 1 ? '' : 'n'} ${whole} temporada${whole === 1 ? '' : 's'}`, `${whole} season${whole === 1 ? '' : 's'} missing`) : '',
        ]
          .filter(Boolean)
          .join(', ');
      }
    }
    const epCount = s.episodes.length;
    unit.detail = [
      seasons.size > 1 ? L(`${seasons.size} temporadas`, `${seasons.size} seasons`) : L(`Temporada ${[...seasons][0] ?? 1}`, `Season ${[...seasons][0] ?? 1}`),
      L(`${epCount} episodio${epCount === 1 ? '' : 's'}`, `${epCount} episode${epCount === 1 ? '' : 's'}`),
    ].join(', ');
    units.push(unit);
  }

  // ---- Videos personales ----
  if (c.personalVideos.length) {
    const cat: CategoryId = 'videos';
    const base = catBase(lc, cat);
    const unit: PlanUnit = {
      id: 'videos',
      kind: 'video',
      category: cat,
      title: L('Videos personales y clips', 'Personal videos and clips'),
      destRel: base,
      ops: [],
      unchanged: 0,
    };
    for (const v of c.personalVideos) makeOp(lc, unit, v.file, joinRel(base, `${sanitizeName(v.file.stem)}.${v.file.ext}`));
    unit.detail = `${c.personalVideos.length} video${c.personalVideos.length === 1 ? '' : 's'}`;
    units.push(unit);
  }

  // ---- Carpetas completas (programas, proyectos, álbumes, documentos) ----
  for (const f of c.folders) {
    const cat = f.container && !['peliculas', 'series', 'anime'].includes(f.container) ? f.container : f.category;
    const base = catBase(lc, cat);
    const destRel = joinRel(base, sanitizeName(f.dir.name));
    const finalRel = reserve(lc, destRel, f.dir.abs);
    const to = path.join(c.root, ...finalRel.split('/'));
    const unit: PlanUnit = {
      id: f.id,
      kind: 'folder',
      category: cat,
      title: f.dir.name,
      destRel: finalRel,
      ops: [],
      unchanged: 0,
      detail: f.dir.bundle
        ? L('Se mueve completa', 'Moves as a whole')
        : L(`Carpeta completa con ${f.dir.totalFiles} archivo${f.dir.totalFiles === 1 ? '' : 's'}`, `Whole folder with ${f.dir.totalFiles} file${f.dir.totalFiles === 1 ? '' : 's'}`),
    };
    if (to.toLowerCase() !== f.dir.abs.toLowerCase() || to !== f.dir.abs) {
      if (to === f.dir.abs) unit.unchanged = f.dir.totalFiles;
      else unit.ops.push({ id: `o${++lc.ops}`, kind: 'move-dir', from: f.dir.abs, to, size: f.dir.totalSize });
    } else unit.unchanged = f.dir.totalFiles;
    units.push(unit);
  }

  // ---- Archivos sueltos por tipo ----
  const looseByCat = new Map<CategoryId, LooseUnit[]>();
  for (const l of c.loose) {
    const cat = l.container && !['peliculas', 'series', 'anime', 'videos'].includes(l.container) ? l.container : l.category;
    if (!looseByCat.has(cat)) looseByCat.set(cat, []);
    looseByCat.get(cat)!.push(l);
  }
  for (const [cat, list] of looseByCat) {
    const base = catBase(lc, cat);
    const groups = prefixGroups(list.map((l) => l.file));
    const unit: PlanUnit = {
      id: `loose-${cat}`,
      kind: 'file-group',
      category: cat,
      title: L(`${categoryLabel(cat)} sueltos`, `Loose ${categoryLabel(cat).toLowerCase()}`),
      destRel: base,
      ops: [],
      unchanged: 0,
      detail: L(`${list.length} archivo${list.length === 1 ? '' : 's'}`, `${list.length} file${list.length === 1 ? '' : 's'}`),
    };
    for (const l of list) {
      const g = groups.get(l.file);
      makeOp(lc, unit, l.file, joinRel(base, g, `${sanitizeName(l.file.stem)}${l.file.ext ? `.${l.file.ext}` : ''}`));
    }
    units.push(unit);
  }

  // ---- Duplicados ----
  if (c.duplicates.length) {
    const unit: PlanUnit = {
      id: 'duplicados',
      kind: 'duplicate',
      category: 'otros',
      title: L('Duplicados exactos', 'Exact duplicates'),
      destRel: 'Duplicados',
      ops: [],
      unchanged: 0,
      detail: L(
        `${c.duplicates.length} copia${c.duplicates.length === 1 ? '' : 's'} idéntica${c.duplicates.length === 1 ? '' : 's'} (puedes borrarlas)`,
        `${c.duplicates.length} identical cop${c.duplicates.length === 1 ? 'y' : 'ies'} (you can delete them)`,
      ),
    };
    for (const d of c.duplicates) makeOp(lc, unit, d.file, joinRel('Duplicados', d.file.name), `Copia de ${d.of}`);
    units.push(unit);
  }

  // ---- Basura del sistema ----
  if (c.junk.length && options.trashJunk) {
    const unit: PlanUnit = {
      id: 'basura',
      kind: 'junk',
      category: 'otros',
      title: L('Archivos basura del sistema', 'System junk files'),
      destRel: 'Papelera de reciclaje',
      ops: c.junk.map((j) => ({ id: `o${++lc.ops}`, kind: 'trash' as const, from: j.abs, to: '', size: j.size })),
      unchanged: 0,
      detail: L(`${c.junk.length} archivo${c.junk.length === 1 ? '' : 's'} (Thumbs.db, desktop.ini...)`, `${c.junk.length} file${c.junk.length === 1 ? '' : 's'} (Thumbs.db, desktop.ini...)`),
    };
    units.push(unit);
  }

  const allOps = units.flatMap((u) => u.ops);
  const renamed = allOps.filter(
    (o) => o.kind === 'move' && path.basename(o.from) !== path.basename(o.to),
  ).length;
  const files = units.reduce((n, u) => n + u.ops.filter((o) => o.kind !== 'write').length + u.unchanged, 0);
  const plan: Plan = {
    id: `plan-${Date.now()}`,
    root: c.root,
    rootName: c.rootName,
    createdAt: Date.now(),
    profile,
    units: units
      .filter((u) => u.ops.length > 0 || u.unchanged > 0)
      .sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.title.localeCompare(b.title, 'es')),
    emptyDirs: options.removeEmptyDirs ? [...new Set(c.emptyDirs.map((d) => d.abs))] : [],
    stats: {
      files,
      bytes: c.tree.totalSize,
      ops: allOps.filter((o) => o.kind !== 'write').length,
      renamed,
      unchanged: units.reduce((n, u) => n + u.unchanged, 0),
      junk: c.junk.length,
      duplicates: c.duplicates.length,
      notes: allOps.filter((o) => o.kind === 'write').length,
    },
    warnings: c.warnings,
  };
  return plan;
}

/** Atajo: plan completo sin IA */
export function planOffline(root: string, tree: DirNode, options: OrganizeOptions): Plan {
  return layout(collect(root, tree), options);
}

export type { PlanOp };
