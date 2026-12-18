import { categoryLabel } from '../engine/constants';
import { formatBytes } from '../engine/text';
import type { CategoryId, Plan, PlanOp, PlanUnit } from '../engine/types';
import { L, locale } from '../shared/i18n';

export { formatBytes };

export type TapeColor = 'roja' | 'azul' | 'verde' | 'amarilla' | 'negra' | 'blanca';

/** Color de la cinta de etiquetadora de cada categoría: solo los tipos de video llevan color, el resto va en cinta negra */
export const CAT_TAPE: Record<CategoryId, TapeColor> = {
  peliculas: 'roja',
  series: 'azul',
  anime: 'verde',
  documentales: 'amarilla',
  shows: 'amarilla',
  videos: 'negra',
  musica: 'negra',
  imagenes: 'negra',
  documentos: 'negra',
  libros: 'negra',
  comics: 'negra',
  subtitulos: 'negra',
  comprimidos: 'negra',
  programas: 'negra',
  proyectos: 'negra',
  otros: 'negra',
};

export const catLabel = categoryLabel;

/** Número con su palabra en singular o plural */
export function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString(locale())} ${n === 1 ? one : many}`;
}

/** Número con su palabra en singular o plural, en el idioma actual */
export function pluralL(n: number, es: [string, string], en: [string, string]) {
  return L(plural(n, es[0], es[1]), plural(n, en[0], en[1]));
}

export const fileCount = (n: number) => pluralL(n, ['archivo', 'archivos'], ['file', 'files']);

export function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} ${L('y', 'and')} ${parts[parts.length - 1]}`;
}

export function cleanError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

const unitFiles = (u: PlanUnit) => u.ops.length + u.unchanged;

/** "91 películas, 17 series, 7 anime y 3 videos personales" */
export function describeContents(units: PlanUnit[]): string {
  const n = (pred: (u: PlanUnit) => boolean, count: (u: PlanUnit) => number = () => 1) =>
    units.filter(pred).reduce((a, u) => a + count(u), 0);
  const byCat = (c: CategoryId) => (u: PlanUnit) => u.category === c && u.kind !== 'junk' && u.kind !== 'duplicate';
  const parts: string[] = [];
  const add = (count: number, es: [string, string], en: [string, string]) => count > 0 && parts.push(pluralL(count, es, en));
  add(n((u) => u.kind === 'movie'), ['película', 'películas'], ['movie', 'movies']);
  add(n((u) => u.kind === 'series' && u.category === 'series'), ['serie', 'series'], ['series', 'series']);
  add(n((u) => u.kind === 'series' && u.category === 'anime'), ['anime', 'anime'], ['anime', 'anime']);
  add(n((u) => u.category === 'documentales'), ['documental', 'documentales'], ['documentary', 'documentaries']);
  add(n((u) => u.category === 'shows'), ['show', 'shows'], ['show', 'shows']);
  add(n(byCat('videos'), unitFiles), ['video personal', 'videos personales'], ['personal video', 'personal videos']);
  add(n(byCat('musica'), unitFiles), ['canción o audio', 'canciones y audios'], ['song or audio file', 'songs and audio files']);
  add(n(byCat('imagenes'), unitFiles), ['imagen', 'imágenes'], ['image', 'images']);
  add(n(byCat('documentos'), unitFiles), ['documento', 'documentos'], ['document', 'documents']);
  add(n(byCat('libros'), unitFiles), ['libro', 'libros'], ['book', 'books']);
  add(n(byCat('comics'), unitFiles), ['cómic', 'cómics'], ['comic', 'comics']);
  add(n(byCat('comprimidos'), unitFiles), ['comprimido', 'comprimidos'], ['archive', 'archives']);
  add(n(byCat('programas'), unitFiles), ['programa', 'programas'], ['program', 'programs']);
  add(n(byCat('proyectos'), unitFiles), ['proyecto', 'proyectos'], ['project', 'projects']);
  add(n((u) => byCat('otros')(u) || byCat('subtitulos')(u), unitFiles), ['archivo más', 'archivos más'], ['other file', 'other files']);
  return joinList(parts);
}

export function profileNote(plan: Plan): string {
  const p = plan.profile;
  if (p.type === 'mixed')
    return L(
      'Carpeta mixta: primero se agrupa cada película, serie o colección y luego todo va a la carpeta de su tipo.',
      'Mixed folder: each movie, series or collection is grouped first, then everything goes to the folder for its type.',
    );
  if (p.single && p.category === 'peliculas')
    return L(
      'Es la carpeta de una sola película: se ordenan dentro su video, subtítulos y extras.',
      'This is the folder of a single movie: its video, subtitles and extras are tidied inside it.',
    );
  if (p.single) return L('Es la carpeta de una sola serie: se ordenan sus temporadas y episodios.', 'This is the folder of a single series: its seasons and episodes are tidied.');
  if (p.category === 'peliculas')
    return L(
      'Es una carpeta de películas: cada película va a su propia carpeta con su nombre y año.',
      'This is a movies folder: each movie goes to its own folder with its title and year.',
    );
  if (p.category === 'series' || p.category === 'anime')
    return L(
      'Es una carpeta de series: cada serie va a su carpeta, con temporadas y episodios numerados.',
      'This is a series folder: each series goes to its own folder, with numbered seasons and episodes.',
    );
  const what = catLabel(p.category).toLowerCase();
  return L(`Es una carpeta de ${what}: se ordena dentro de esta misma carpeta.`, `This is a folder of ${what}: it is tidied inside this same folder.`);
}

export function relPath(root: string, p: string): string {
  if (!p) return '';
  if (p.toLowerCase().startsWith(root.toLowerCase())) return p.slice(root.length).replace(/^[\\/]+/, '');
  return p;
}

export function splitDir(rel: string): { dir: string; name: string } {
  const i = Math.max(rel.lastIndexOf('\\'), rel.lastIndexOf('/'));
  return i < 0 ? { dir: '', name: rel } : { dir: rel.slice(0, i + 1), name: rel.slice(i + 1) };
}

export function folderName(p: string): string {
  const parts = p.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

export function opBytes(ops: PlanOp[]) {
  return ops.reduce((a, o) => a + (o.size || 0), 0);
}

export function relTime(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `${L('Hoy', 'Today')}, ${time}`;
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `${L('Ayer', 'Yesterday')}, ${time}`;
  const date = d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
  return `${date}, ${time}`;
}
