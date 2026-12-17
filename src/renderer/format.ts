import { CATEGORIES } from '../engine/constants';
import { formatBytes } from '../engine/text';
import type { CategoryId, Plan, PlanOp, PlanUnit } from '../engine/types';

export { formatBytes };

/** Color del lomo de cada categoría */
export const CAT_COLOR: Record<CategoryId, string> = {
  peliculas: '#e39b7b',
  series: '#7fb2e6',
  anime: '#e58fb5',
  documentales: '#9ccb8a',
  shows: '#c3a0e8',
  videos: '#d9c77a',
  musica: '#6fcfc6',
  imagenes: '#f0a3a3',
  documentos: '#aeb8c4',
  libros: '#d7a86e',
  comics: '#f2946f',
  subtitulos: '#8e9aa8',
  comprimidos: '#a39e93',
  programas: '#86a2dc',
  proyectos: '#8fd19e',
  otros: '#8a929c',
};

export const catLabel = (c: CategoryId) => CATEGORIES[c]?.label ?? c;

export function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
}

export function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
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
  const add = (count: number, one: string, many: string) => count > 0 && parts.push(plural(count, one, many));
  add(n((u) => u.kind === 'movie'), 'película', 'películas');
  add(n((u) => u.kind === 'series' && u.category === 'series'), 'serie', 'series');
  add(n((u) => u.kind === 'series' && u.category === 'anime'), 'anime', 'anime');
  add(n((u) => u.category === 'documentales'), 'documental', 'documentales');
  add(n((u) => u.category === 'shows'), 'show', 'shows');
  add(n(byCat('videos'), unitFiles), 'video personal', 'videos personales');
  add(n(byCat('musica'), unitFiles), 'canción o audio', 'canciones y audios');
  add(n(byCat('imagenes'), unitFiles), 'imagen', 'imágenes');
  add(n(byCat('documentos'), unitFiles), 'documento', 'documentos');
  add(n(byCat('libros'), unitFiles), 'libro', 'libros');
  add(n(byCat('comics'), unitFiles), 'cómic', 'cómics');
  add(n(byCat('comprimidos'), unitFiles), 'comprimido', 'comprimidos');
  add(n(byCat('programas'), unitFiles), 'programa', 'programas');
  add(n(byCat('proyectos'), unitFiles), 'proyecto', 'proyectos');
  add(n((u) => byCat('otros')(u) || byCat('subtitulos')(u), unitFiles), 'archivo más', 'archivos más');
  return joinList(parts);
}

export function profileNote(plan: Plan): string {
  const p = plan.profile;
  if (p.type === 'mixed') return 'Carpeta mixta: primero se agrupa cada película, serie o colección y luego todo va a la carpeta de su tipo.';
  if (p.single && p.category === 'peliculas') return 'Es la carpeta de una sola película: se ordenan dentro su video, subtítulos y extras.';
  if (p.single) return 'Es la carpeta de una sola serie: se ordenan sus temporadas y episodios.';
  if (p.category === 'peliculas') return 'Es una carpeta de películas: cada película va a su propia carpeta con su nombre y año.';
  if (p.category === 'series' || p.category === 'anime') return 'Es una carpeta de series: cada serie va a su carpeta, con temporadas y episodios numerados.';
  return `Es una carpeta de ${catLabel(p.category).toLowerCase()}: se ordena dentro de esta misma carpeta.`;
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
  const time = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Hoy, ${time}`;
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Ayer, ${time}`;
  return `${d.toLocaleDateString('es', { day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })}, ${time}`;
}
