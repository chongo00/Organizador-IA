// Análisis de nombres de archivos y carpetas multimedia, sin IA.
// Entiende nombres de descargas ("Movie.2014.1080p.BluRay.x264"), series ("S01E02", "1x02",
// "Capítulo 3", "Episodio (2)"), anime ("[Grupo] Titulo - 01 [720p]"), partes ("PARTE 01") y más.

import {
  ANIME_GROUPS,
  DOCUMENTARY_WORDS,
  LANGUAGE_CODES,
  LANGUAGE_PATTERNS,
  RELEASE_TAGS,
  SHOW_WORDS,
  SOFT_TAGS,
} from './constants';
import type { ParsedName } from './types';
import { smartCase, stripAccents, wordsKey } from './text';

const EXTRA_SOFT = new Set([
  'docu',
  'espana',
  'españa',
  'latinoamerica',
  'latinoamérica',
  'mexico',
  'méxico',
  'argentina',
  'audio',
  'trailer',
]);

const DECIMAL_MARK = '․';

function isSoftWord(w: string): boolean {
  const lw = stripAccents(w.toLowerCase()).replace(/[^a-z0-9+-]/g, '');
  if (!lw) return true;
  return SOFT_TAGS.has(lw) || EXTRA_SOFT.has(lw) || RELEASE_TAGS.has(lw);
}

function isReleaseToken(token: string): boolean {
  const clean = token.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9+]+$/g, '');
  if (!clean) return false;
  if (RELEASE_TAGS.has(clean)) return true;
  if (/^\d{3,4}[pi]$/.test(clean)) return true;
  if (/^(480|576|720|1080|2160)$/.test(clean)) return true;
  if (/^x26[45]/.test(clean) || /^h26[45]/.test(clean)) return true;
  if (/^\d{1,2}bit$/.test(clean)) return true;
  if (/^\d{2,4}mb$/.test(clean) || /^\d(\.\d)?gb$/.test(clean)) return true;
  if (/^(ddp|dd|aac|ac3|eac3)\d/.test(clean)) return true;
  // "HEVC-PSA", "720p-Dual-Lat", "WEB-DL"
  if (clean.includes('-')) {
    const parts = clean.split('-').filter(Boolean);
    if (parts.length > 1 && parts.some((p) => RELEASE_TAGS.has(p) || /^\d{3,4}p$/.test(p))) {
      // Evita falsos positivos como "Spider-Man"
      return true;
    }
    if (clean === 'web-dl' || clean === 'web-rip' || clean === 'blu-ray') return true;
  }
  return false;
}

/** Quita paréntesis cuyo contenido es solo etiquetas (idioma, "movie", "SIN CENSURA"...) */
function removeSoftParens(s: string): string {
  let prev = '';
  let out = s;
  while (prev !== out) {
    prev = out;
    out = out.replace(/\(([^()]*)\)/g, (m, inner: string) => {
      const words = inner.split(/[\s,]+/).filter(Boolean);
      if (words.length === 0) return ' ';
      if (words.every(isSoftWord)) return ' ';
      return m;
    });
  }
  return out;
}

function detectLanguage(text: string): string | undefined {
  for (const [re, code] of LANGUAGE_PATTERNS) {
    if (re.test(text)) return code;
  }
  return undefined;
}

interface Marker {
  index: number;
  end: number;
}

function firstMatch(re: RegExp, t: string): (RegExpExecArray & Marker) | null {
  re.lastIndex = 0;
  const m = re.exec(t);
  if (!m) return null;
  return Object.assign(m, { index: m.index, end: m.index + m[0].length });
}

function cleanTitle(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—_,.:;~#]+/, '')
    .replace(/[\s\-–—_,.:;~#(¡¿[]+$/, '')
    .replace(/\(\s*$/, '')
    .trim();
}

/** Palabras que pueden ser parte real de un título ("Scary Movie", "Full Metal", "Color Out of Space") */
const KEEP_AT_END = new Set(['movie', 'pelicula', 'película', 'film', 'full', 'color', 'colour', 'ver', 'gratis', 'online', 'docu', 'audio', 'trailer']);

function stripTrailingSoft(s: string): string {
  const words = s.split(' ');
  while (words.length > 1) {
    const last = words[words.length - 1];
    const lw = stripAccents(last.toLowerCase()).replace(/[^a-z0-9+-]/g, '');
    if (lw && KEEP_AT_END.has(lw)) break;
    if (!isSoftWord(last)) break;
    words.pop();
  }
  return words.join(' ');
}

const YEAR_RE = /(?:^|[\s(\[])((?:19[2-9]\d|20[0-4]\d))(?=$|[\s)\]])/g;

export function parseName(input: string): ParsedName {
  let raw = input.trim();
  // Extensiones dobles: "pelicula.srt.srt", "video.mp4.part"
  raw = raw.replace(/\.(srt|ass|ssa|sub|vtt|mkv|mp4|avi)$/i, '');

  // Sufijo de subtítulo, como los que pone este mismo programa: "Serie - S01E01.es", ".es.2", "Película (2014).2"
  let subLanguage: string | undefined;
  const subTag = /\.([a-z]{2,3}(?:-[a-z0-9]{2,3})?)(?:\.(\d{1,2}))?$/i.exec(raw);
  if (subTag && LANGUAGE_CODES[subTag[1].toLowerCase()]) {
    subLanguage = LANGUAGE_CODES[subTag[1].toLowerCase()];
    raw = raw.slice(0, subTag.index);
  } else {
    const subIndex = /\)\.(\d{1,2})$/.exec(raw);
    if (subIndex) raw = raw.slice(0, subIndex.index + 1);
  }

  const result: ParsedName = {
    title: '',
    hasReleaseTags: false,
    isDocumentary: false,
    isSpecial: false,
    isSample: false,
    animeHint: false,
  };

  const lowerRaw = raw.toLowerCase();
  if (ANIME_GROUPS.some((g) => lowerRaw.includes(g))) result.animeHint = true;
  if (/\b(japa|japanese|jpn|japon[eé]s|vose|sub esp|sub español|sub espanol)\b/i.test(raw) && /\b(japa|japanese|jpn|japon)/i.test(raw)) {
    result.animeHint = true;
  }
  if (/\bsample\b/i.test(raw)) result.isSample = true;

  let t = raw;

  // Grupo al inicio: "[Erai-raws] Titulo"
  const group = /^\s*[[【]([^\]】]{1,40})[\]】]\s*/.exec(t);
  if (group) {
    result.releaseGroup = group[1].trim();
    t = t.slice(group[0].length);
  }

  // Menciones de canales de Telegram: "@CC_ALL", "[@MoviesHDChannel™]"
  t = t.replace(/\[[^\]]*@[^\]]*\]/g, ' ').replace(/@[\w.\-™®]+/g, ' ');

  // "Episodio (2)" -> "Episodio 2"
  t = t.replace(/(?<!\p{L})(episodio|episode|cap[ií]tulo|capitulo|cap|ep)[\s_.]*\(\s*(\d{1,4})\s*\)/giu, '$1 $2');

  // Versión que puso este programa: "Serie - S01E10 (versión 2)", "Película - Versión 2"
  const ver = /\s*(?:\((?:versi[oó]n|version)\s*(\d{1,2})\)|-\s+(?:versi[oó]n|version)\s+(\d{1,2}))\s*$/iu.exec(t);
  if (ver) {
    result.version = Number(ver[1] ?? ver[2]);
    t = t.slice(0, ver.index);
  }

  // Contador de copias al final: "archivo (2)"
  const copy = /\s*\((\d{1,2})\)\s*$/.exec(t);
  if (copy) {
    result.copyIndex = Number(copy[1]);
    t = t.slice(0, copy.index);
  }

  // Números de episodio entre corchetes: "[01]"
  t = t.replace(/\[(\d{1,4})(?:v\d)?\]/g, ' - $1 ');
  // Resto de corchetes y llaves (incluye corchetes sin cerrar, típicos de nombres truncados)
  t = t.replace(/\[[^\]]*(\]|$)/g, ' ').replace(/\{[^}]*(\}|$)/g, ' ');

  // Separadores
  // Nombres sin espacios ni puntos que usan guiones como separadores: "01x04-Tronquitos-Hora-de-Aventura"
  if (!/\s/.test(t.trim()) && (t.match(/\./g) || []).length <= 1 && (t.match(/-/g) || []).length >= 2) {
    t = t.replace(/-/g, ' ');
  }
  t = t.replace(/_/g, ' ');
  t = t.replace(/\b(?:[A-Za-z]\.){2,}[A-Za-z]?\b\.?/g, (m) => `${m.replace(/\./g, '')} `);
  t = t.replace(/(\b\d{1,3})\.(\d)(?!\d)/g, `$1${DECIMAL_MARK}$2`);
  // Episodio decimal tras el código: "S01E07.5"
  t = t.replace(/(\bS\d{1,2}\s?E\d{1,4})\.(\d)(?![\dp])/gi, `$1${DECIMAL_MARK}$2`);
  t = t.replace(/\./g, ' ');
  t = t.replace(new RegExp(DECIMAL_MARK, 'g'), '.');
  t = t.replace(/\s+/g, ' ').trim();
  t = removeSoftParens(t);
  t = t.replace(/\s+/g, ' ').trim();

  // ---- Marcadores ----
  const cuts: number[] = [];
  let episodeMarkerEnd = -1;

  const sxe = firstMatch(/\bS(\d{1,2})\s?E(\d{1,4})(?:\.(\d))?(?:-?E(\d{1,4})|-(\d{1,4}))?(?![\dp])/i, t);
  const nxm = !sxe ? firstMatch(/\b(\d{1,2})x(\d{2,3})(?!\d)/i, t) : null;
  if (sxe) {
    result.season = Number(sxe[1]);
    result.episode = Number(sxe[2]);
    if (sxe[3]) result.episodeLabel = `${sxe[2]}.${sxe[3]}`;
    const endEp = sxe[4] ?? sxe[5];
    if (endEp) result.episodeEnd = Number(endEp);
    cuts.push(sxe.index);
    episodeMarkerEnd = sxe.end;
  } else if (nxm) {
    result.season = Number(nxm[1]);
    result.episode = Number(nxm[2]);
    cuts.push(nxm.index);
    episodeMarkerEnd = nxm.end;
  }

  // Temporada: "Season 1", "Temporada 2", "Temp1", "4th Season", "S2"
  if (result.season === undefined) {
    const season =
      firstMatch(/\b(?:season|temporada|temp|saison|staffel)\s*\.?\s*(\d{1,2})(?!\d)/i, t) ||
      firstMatch(/\b(\d{1,2})(?:st|nd|rd|th|ª|º|a)?\s+(?:season|temporada)\b/i, t) ||
      firstMatch(/\bS(\d{1,2})(?![\dE])\b/i, t);
    if (season) {
      result.season = Number(season[1]);
      cuts.push(season.index);
      if (episodeMarkerEnd < season.end) episodeMarkerEnd = Math.max(episodeMarkerEnd, season.end);
    }
  }

  // Partes de una película: "PARTE 01", "CD1", "Disc 2"
  const disc = firstMatch(/\b(?:cd|disc|disco|dvd)\s*(\d{1,2})\b/i, t);
  const partWord = firstMatch(/\b(?:parte|part|pt)\s*\.?\s*(\d{1,2}|i{1,3}|iv)\b/i, t);

  // Episodio por palabra clave
  if (result.episode === undefined) {
    const epWord = firstMatch(
      /\b(?:episodio|episode|epis[oó]dio|cap[ií]tulo|capitulo|cap|chapter|ep)\s*\.?\s*(\d{1,4}(?:\.\d)?)(?![\dp])/i,
      t,
    );
    const eOnly = !epWord ? firstMatch(/\bE(\d{2,4})(?![\dp])/i, t) : null;
    const anyEp = epWord || eOnly;
    if (anyEp) {
      const val = anyEp[1];
      if (val.includes('.')) {
        result.episode = Math.floor(Number(val));
        result.episodeLabel = val;
      } else {
        result.episode = Number(val);
      }
      cuts.push(anyEp.index);
      episodeMarkerEnd = anyEp.end;
    } else {
      const bare = firstMatch(/\b(?:episodio|episode|cap[ií]tulo|capitulo)\s*$/i, t);
      if (bare) {
        result.bareEpisodeKeyword = true;
        cuts.push(bare.index);
      }
    }
  }

  // Anime: "Titulo - 01", "Titulo - 01v2"
  if (result.episode === undefined && !partWord) {
    const dash = firstMatch(/\s[-–]\s(\d{1,4})(?:v\d)?(?=\s|$)/, t);
    if (dash) {
      const n = Number(dash[1]);
      const isYear = dash[1].length === 4 && n >= 1920 && n <= 2049;
      if (!isYear) {
        result.episode = n;
        cuts.push(dash.index);
        episodeMarkerEnd = dash.end;
        if (result.releaseGroup) result.animeHint = true;
      }
    }
  }

  // Año
  const years: Array<{ year: number; index: number }> = [];
  YEAR_RE.lastIndex = 0;
  let ym: RegExpExecArray | null;
  while ((ym = YEAR_RE.exec(t))) {
    const index = ym.index + ym[0].indexOf(ym[1]);
    years.push({ year: Number(ym[1]), index });
  }
  let yearCut: number | undefined;
  if (years.length) {
    const candidates = years.filter((y) => y.index > 0);
    const chosen = candidates.length ? candidates[candidates.length - 1] : undefined;
    if (chosen) {
      // Si el año aparece después del marcador de episodio, no corta el título de la serie
      result.year = chosen.year;
      yearCut = chosen.index;
      cuts.push(chosen.index);
    }
  }

  if (result.episode !== undefined) {
    // En un episodio, "Part I" forma parte del título del episodio
  } else if (partWord && !result.year) {
    const roman: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4 };
    const v = partWord[1].toLowerCase();
    result.part = roman[v] ?? Number(v);
    cuts.push(partWord.index);
    episodeMarkerEnd = Math.max(episodeMarkerEnd, partWord.end);
  } else if (disc) {
    result.part = Number(disc[1]);
    cuts.push(disc.index);
  }

  // Etiquetas técnicas
  const tokens = t.split(' ');
  let pos = 0;
  let tagCut: number | undefined;
  for (const tok of tokens) {
    if (pos > 0 && isReleaseToken(tok)) {
      tagCut = pos;
      result.hasReleaseTags = true;
      break;
    }
    pos += tok.length + 1;
  }
  if (tagCut !== undefined) cuts.push(tagCut);
  const q = /\b(480|576|720|1080|2160)p\b/i.exec(t) || /\b4k\b/i.exec(t);
  if (q) result.quality = q[0].toLowerCase() === '4k' ? '2160p' : `${q[1]}p`;

  const firstCut = cuts.length ? Math.min(...cuts) : t.length;
  let title = t.slice(0, firstCut);

  // Título del episodio: lo que hay entre el marcador y la siguiente etiqueta/año
  if (episodeMarkerEnd >= 0 && result.episode !== undefined) {
    const nextCuts = cuts.filter((c) => c >= episodeMarkerEnd);
    const stop = nextCuts.length ? Math.min(...nextCuts) : t.length;
    let epTitle = cleanTitle(t.slice(episodeMarkerEnd, stop));
    epTitle = stripTrailingSoft(epTitle);
    epTitle = epTitle
      .split(' ')
      .filter((w) => !isSoftWord(w) || /^[a-z]/.test(w))
      .join(' ');
    epTitle = cleanTitle(epTitle);
    if (epTitle && /\p{L}/u.test(epTitle) && !epTitle.split(' ').every(isSoftWord)) {
      result.episodeTitle = smartCase(epTitle);
    }
  }

  // "Ciudad AKA Norte" -> "Ciudad"
  title = title.replace(/\s+(?:aka|a k a)\s+.*$/i, '');
  title = cleanTitle(title);
  title = stripTrailingSoft(title);
  title = cleanTitle(title);

  // Número suelto al inicio o al final (posible episodio)
  if (result.episode === undefined && result.part === undefined) {
    const only = /^(\d{1,4})$/.exec(title);
    const trailing = /^(.*\D)[\s\-–]+(\d{1,4})$/.exec(title);
    const leading = /^(\d{1,4})[\s\-–]+(\D.*)$/.exec(title);
    if (only) {
      result.numbered = { title: '', number: Number(only[1]), position: 'only' };
    } else if (trailing && !(trailing[2].length === 4 && Number(trailing[2]) >= 1920)) {
      result.numbered = { title: cleanTitle(trailing[1]), number: Number(trailing[2]), position: 'trailing' };
    } else if (leading) {
      result.numbered = { title: cleanTitle(leading[2]), number: Number(leading[1]), position: 'leading' };
    }
  }

  // Si el único año está al inicio y no hay más texto, es parte del título ("1917", "2012")
  if (!title && years.length && result.year === undefined && result.episode === undefined) {
    title = String(years[0].year);
  }

  result.title = smartCase(title);
  if (result.numbered) result.numbered.title = smartCase(result.numbered.title);

  const wk = ` ${wordsKey(raw)} `;
  if (DOCUMENTARY_WORDS.some((w) => wk.includes(` ${w} `))) result.isDocumentary = true;
  const tk = ` ${wordsKey(title)} `;
  if (SHOW_WORDS.some((w) => tk.includes(` ${wordsKey(w)} `))) result.isSpecial = true;

  // Idioma (útil para subtítulos): se busca después del año o de las etiquetas técnicas
  const tailStart = Math.min(tagCut ?? t.length, yearCut ?? t.length);
  const tail = t.slice(tailStart);
  const lastDot = /[._ ]([a-z]{2,3}(?:-[a-z]{2,3})?)$/i.exec(raw);
  const parenText = (raw.match(/\(([^)]*)\)/g) || []).join(' ');
  result.language =
    subLanguage || (lastDot && LANGUAGE_CODES[lastDot[1].toLowerCase()]) || detectLanguage(`${tail} ${parenText}`) || undefined;

  return result;
}

/** Nombre de carpeta que indica una temporada ("Temporada 2", "temp 1", "Season 03", "S2", "2") */
export function parseSeasonFolder(name: string): { season: number; title: string } | null {
  const n = name.trim();
  if (/^(especiales|specials|extras|season 0+|temporada 0+)$/i.test(n)) return { season: 0, title: '' };
  if (/^\d{1,2}$/.test(n) && Number(n) <= 30) return { season: Number(n), title: '' };
  const p = parseName(n);
  if (p.season !== undefined && p.episode === undefined) return { season: p.season, title: p.title };
  return null;
}
