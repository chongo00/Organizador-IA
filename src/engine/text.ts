// Utilidades de texto: normalización, claves de comparación y nombres válidos en Windows.

/** Quita acentos y diacríticos */
export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Clave de comparación: minúsculas, sin acentos, solo letras y números */
export function keyOf(s: string): string {
  return stripAccents(s)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '');
}

/** Versión con espacios (para búsquedas por palabra) */
export function wordsKey(s: string): string {
  return stripAccents(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SMALL_WORDS = new Set(
  (
    'a an and as at but by for in of on or the to vs via de del la las el los y e o u en con por para al lo un una unos unas no x'
  ).split(' '),
);

function isAllUpper(s: string): boolean {
  const letters = s.replace(/[^\p{L}]/gu, '');
  return letters.length > 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
}

function isAllLower(s: string): boolean {
  const letters = s.replace(/[^\p{L}]/gu, '');
  return letters.length > 3 && letters === letters.toLowerCase() && letters !== letters.toUpperCase();
}

/** Capitaliza solo si el título está todo en mayúsculas o todo en minúsculas */
export function smartCase(title: string): string {
  if (!isAllUpper(title) && !isAllLower(title)) return title;
  // Siglas cortas de una palabra ("GOAT", "BMS") se respetan
  if (!title.includes(' ') && title.length <= 5 && isAllUpper(title)) return title;
  const words = title.toLowerCase().split(' ');
  return words
    .map((w, i) => {
      if (!w) return w;
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      // números romanos
      if (/^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

/** Puntuación de "calidad" de una forma de escribir un título (para elegir la mejor) */
export function titleQuality(s: string): number {
  let q = 0;
  if (!isAllUpper(s) && !isAllLower(s)) q += 4;
  if (/[À-ſ]/.test(s)) q += 1; // tiene acentos
  if (/^[\p{Lu}0-9]/u.test(s)) q += 1;
  // Title Case suele ser la forma "oficial" en nombres de descarga
  const words = s.split(' ').filter((w) => w.length > 3);
  if (words.length && words.every((w) => /^[\p{Lu}0-9]/u.test(w))) q += 1;
  return q;
}

/** Elige la mejor forma de escribir un título entre varias candidatas (con frecuencia) */
export function bestTitle(candidates: Map<string, number>): string {
  let best = '';
  let bestScore = -Infinity;
  for (const [title, count] of candidates) {
    const score = count * 10 + titleQuality(title) * 3 - Math.abs(title.length - 30) * 0.01;
    if (score > bestScore) {
      best = title;
      bestScore = score;
    }
  }
  return best;
}

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/**
 * Convierte un texto en un nombre de archivo/carpeta válido en Windows.
 * No incluye la extensión.
 */
export function sanitizeName(name: string, maxLen = 150): string {
  let s = name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s*:\s*/g, ' - ')
    .replace(/[<>"|?*]/g, '')
    .replace(/[\\/]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  // sin puntos ni espacios al final
  s = s.replace(/[. ]+$/g, '');
  if (!s) s = 'Sin nombre';
  if (RESERVED.test(s)) s = `${s}_`;
  if (s.length > maxLen) s = s.slice(0, maxLen).replace(/[. ]+$/g, '');
  return s;
}

/** Escapa caracteres especiales de expresiones regulares */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}
