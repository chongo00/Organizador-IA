// Ejecutor: aplica el plan moviendo/renombrando archivos de verdad.
// - Escribe un registro (journal) línea por línea para poder deshacer, incluso si se corta.
// - Se recupera solo de los errores comunes: archivo en uso, solo lectura, nombre repetido,
//   ruta demasiado larga, caracteres inválidos, mover entre discos, duplicados exactos.

import { createHash } from 'crypto';
import { promises as fsp, constants as fsc } from 'fs';
import path from 'path';
import { sanitizeName, stripAccents } from './text';
import type { ExecutionResult, HistoryEntry, OpResult, Plan, PlanOp, ProgressEvent } from './types';

export interface ExecuteOptions {
  journalDir: string;
  onProgress?: (e: ProgressEvent) => void;
  signal?: { cancelled: boolean };
  /** Envía un archivo a la papelera de reciclaje (Electron: shell.trashItem) */
  trash?: (p: string) => Promise<void>;
  /** Solo para pruebas: reintentos más rápidos */
  retryDelays?: number[];
}

type JournalLine =
  | { type: 'header'; id: string; root: string; createdAt: number; total: number }
  | { type: 'mkdir'; path: string }
  | { type: 'move'; from: string; to: string; dir?: boolean }
  | { type: 'trash'; from: string }
  | { type: 'rmdir'; path: string }
  | { type: 'end'; done: number; fixed: number; skipped: number; failed: number; cancelled: boolean }
  | { type: 'undone'; at: number; restored: number; failed: number };

class Journal {
  private handle: import('fs').promises.FileHandle | null = null;
  constructor(public file: string) {}
  async open() {
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    this.handle = await fsp.open(this.file, 'a');
  }
  async write(line: JournalLine) {
    if (!this.handle) await this.open();
    await this.handle!.write(`${JSON.stringify(line)}\n`);
  }
  async close() {
    await this.handle?.close();
    this.handle = null;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function exists(p: string): Promise<boolean> {
  try {
    await fsp.lstat(p);
    return true;
  } catch {
    return false;
  }
}

async function quickHash(file: string, size: number): Promise<string> {
  const h = createHash('sha1');
  h.update(String(size));
  const fd = await fsp.open(file, 'r');
  try {
    const chunk = 64 * 1024;
    const buf = Buffer.alloc(Math.min(chunk, size));
    if (size > 0) {
      await fd.read(buf, 0, buf.length, 0);
      h.update(buf);
      if (size > chunk) {
        const tail = Buffer.alloc(Math.min(chunk, size - chunk));
        await fd.read(tail, 0, tail.length, size - tail.length);
        h.update(tail);
      }
    }
  } finally {
    await fd.close();
  }
  return h.digest('hex');
}

async function sameContent(a: string, b: string): Promise<boolean> {
  try {
    const [sa, sb] = await Promise.all([fsp.stat(a), fsp.stat(b)]);
    if (!sa.isFile() || !sb.isFile() || sa.size !== sb.size) return false;
    return (await quickHash(a, sa.size)) === (await quickHash(b, sb.size));
  } catch {
    return false;
  }
}

async function uniquePath(target: string, taken: Set<string>): Promise<string> {
  const dir = path.dirname(target);
  const ext = path.extname(target);
  const base = path.basename(target, ext);
  for (let i = 2; i < 1000; i++) {
    const cand = path.join(dir, `${base} (${i})${ext}`);
    if (!taken.has(cand.toLowerCase()) && !(await exists(cand))) return cand;
  }
  return path.join(dir, `${base} (${Date.now()})${ext}`);
}

function errCode(e: unknown): string {
  return (e as NodeJS.ErrnoException)?.code ?? 'UNKNOWN';
}

function friendly(code: string): string {
  switch (code) {
    case 'EBUSY':
      return 'El archivo está abierto en otro programa';
    case 'EPERM':
    case 'EACCES':
      return 'Windows no dio permiso para moverlo';
    case 'ENOENT':
      return 'El archivo ya no existe';
    case 'ENOSPC':
      return 'No hay espacio suficiente en el disco';
    case 'ENAMETOOLONG':
      return 'La ruta es demasiado larga';
    case 'EXDEV':
      return 'Está en otro disco';
    default:
      return `Error ${code}`;
  }
}

/** El Explorador y muchos reproductores fallan con rutas de más de 260 caracteres */
const MAX_PATH = 250;
function shortenIfNeeded(target: string): string {
  if (target.length <= MAX_PATH) return target;
  const dir = path.dirname(target);
  const ext = path.extname(target);
  const base = path.basename(target, ext);
  const room = MAX_PATH - dir.length - 1 - ext.length;
  if (room < 12) return target; // la carpeta en sí ya es demasiado larga: se deja como está
  return path.join(dir, `${sanitizeName(base.slice(0, room).trim())}${ext}`);
}

export class Executor {
  private journal: Journal;
  private createdDirs = new Set<string>();
  private pendingSources = new Set<string>();
  private takenTargets = new Set<string>();
  private fixes: string[] = [];
  private delays: number[];

  constructor(
    private plan: Plan,
    private opts: ExecuteOptions,
    public journalId = `${new Date().toISOString().replace(/[:.]/g, '-')}`,
  ) {
    this.journal = new Journal(path.join(opts.journalDir, `${this.journalId}.jsonl`));
    this.delays = opts.retryDelays ?? [150, 400, 900, 1800, 3500];
  }

  private async ensureDir(dir: string): Promise<void> {
    const missing: string[] = [];
    let cur = dir;
    while (!(await exists(cur))) {
      missing.unshift(cur);
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    for (const d of missing) {
      try {
        await fsp.mkdir(d);
      } catch (e) {
        if (errCode(e) !== 'EEXIST') throw e;
        continue;
      }
      this.createdDirs.add(d.toLowerCase());
      await this.journal.write({ type: 'mkdir', path: d });
    }
  }

  /** Mueve con reintentos y arreglos automáticos. Devuelve la ruta final. */
  private async robustRename(from: string, to: string, isDir: boolean): Promise<string> {
    let target = to;
    let clearedReadOnly = false;
    let shortened = false;
    let asciiFallback = false;
    for (let attempt = 0; ; attempt++) {
      try {
        await fsp.rename(from, target);
        return target;
      } catch (e) {
        const code = errCode(e);
        if ((code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') && attempt < this.delays.length) {
          if (!clearedReadOnly && code !== 'EBUSY') {
            clearedReadOnly = true;
            try {
              await fsp.chmod(from, isDir ? 0o777 : 0o666);
              this.fixes.push('Se quitó el atributo de solo lectura');
            } catch {
              /* sin permiso para cambiarlo */
            }
          }
          await sleep(this.delays[attempt]);
          continue;
        }
        if (code === 'EXDEV') {
          await this.copyAcrossDevices(from, target, isDir);
          this.fixes.push('Se copió entre discos y se verificó el tamaño');
          return target;
        }
        if ((code === 'EEXIST' || code === 'ENOTEMPTY') && attempt < 5) {
          target = await uniquePath(target, this.takenTargets);
          this.fixes.push('Ya existía un archivo con ese nombre; se agregó un número');
          continue;
        }
        if ((code === 'ENAMETOOLONG' || (code === 'ENOENT' && target.length >= 240)) && !shortened) {
          shortened = true;
          const ext = path.extname(target);
          const base = path.basename(target, ext);
          const room = Math.max(20, 230 - path.dirname(target).length - ext.length);
          target = path.join(path.dirname(target), `${sanitizeName(base.slice(0, room))}${ext}`);
          this.fixes.push('Se acortó el nombre porque la ruta era demasiado larga');
          continue;
        }
        if ((code === 'EINVAL' || code === 'ENOENT') && !asciiFallback && (await exists(from))) {
          asciiFallback = true;
          const ext = path.extname(target);
          const base = stripAccents(path.basename(target, ext)).replace(/[^\x20-\x7e]/g, '');
          target = path.join(path.dirname(target), `${sanitizeName(base)}${ext}`);
          await this.ensureDir(path.dirname(target));
          this.fixes.push('Se quitaron caracteres que Windows no acepta');
          continue;
        }
        throw e;
      }
    }
  }

  private async copyAcrossDevices(from: string, to: string, isDir: boolean): Promise<void> {
    if (isDir) {
      await fsp.cp(from, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    } else {
      await fsp.copyFile(from, to, fsc.COPYFILE_EXCL);
      const [a, b] = await Promise.all([fsp.stat(from), fsp.stat(to)]);
      if (a.size !== b.size) {
        await fsp.rm(to, { force: true });
        throw Object.assign(new Error('La copia no coincide'), { code: 'EIO' });
      }
      await fsp.utimes(to, a.atime, a.mtime);
    }
    await fsp.rm(from, { recursive: isDir, force: true });
  }

  /** Ejecuta una operación. Devuelve 'defer' si el destino lo ocupa un archivo que todavía se va a mover. */
  private async runOp(op: PlanOp): Promise<OpResult | 'defer'> {
    const base: OpResult = { opId: op.id, status: 'ok', from: op.from, to: op.to };
    this.fixes = [];
    if (!(await exists(op.from))) {
      return { ...base, status: 'skipped', message: 'El archivo ya no existe (quizá se movió o borró)' };
    }

    if (op.kind === 'trash') {
      try {
        if (this.opts.trash) await this.opts.trash(op.from);
        else await fsp.rm(op.from, { force: true });
        await this.journal.write({ type: 'trash', from: op.from });
        return base;
      } catch (e) {
        return { ...base, status: 'skipped', message: `No se pudo enviar a la papelera: ${friendly(errCode(e))}` };
      }
    }

    const isDir = op.kind === 'move-dir';
    let target = shortenIfNeeded(op.to);
    if (target !== op.to) this.fixes.push('Se acortó el nombre porque la ruta era demasiado larga');
    const caseOnly = target.toLowerCase() === op.from.toLowerCase();

    await this.ensureDir(path.dirname(target));

    if (!caseOnly && (await exists(target))) {
      if (this.pendingSources.has(target.toLowerCase())) return 'defer';
      if (!isDir && (await sameContent(op.from, target))) {
        // Copia idéntica: va a "Duplicados" en lugar de pisar nada
        const dupDir = path.join(this.plan.root, 'Duplicados');
        await this.ensureDir(dupDir);
        const first = path.join(dupDir, path.basename(op.from));
        target = (await exists(first)) || this.takenTargets.has(first.toLowerCase()) ? await uniquePath(first, this.takenTargets) : first;
        this.fixes.push('Ya existía una copia idéntica; esta se apartó en "Duplicados"');
      } else {
        target = await uniquePath(target, this.takenTargets);
        this.fixes.push(`Ya existía "${path.basename(op.to)}"; se guardó como "${path.basename(target)}"`);
      }
    }

    try {
      if (caseOnly && target !== op.from) {
        // Cambio solo de mayúsculas: paso intermedio por un nombre temporal
        const tmp = `${op.from}.tmp-${Date.now()}`;
        await this.robustRename(op.from, tmp, isDir);
        target = await this.robustRename(tmp, target, isDir);
      } else {
        target = await this.robustRename(op.from, target, isDir);
      }
    } catch (e) {
      const code = errCode(e);
      return { ...base, status: code === 'EBUSY' || code === 'ENOENT' ? 'skipped' : 'failed', message: friendly(code) };
    }

    this.pendingSources.delete(op.from.toLowerCase());
    this.takenTargets.add(target.toLowerCase());
    await this.journal.write({ type: 'move', from: op.from, to: target, dir: isDir || undefined });
    if (this.fixes.length) return { ...base, to: target, status: 'fixed', message: [...new Set(this.fixes)].join('. ') };
    return { ...base, to: target };
  }

  private async cleanupDirs(sources: string[]): Promise<number> {
    const root = path.resolve(this.plan.root).toLowerCase();
    const candidates = new Set<string>();
    for (const s of sources) {
      let d = path.dirname(s);
      while (d.toLowerCase().startsWith(root) && d.toLowerCase() !== root) {
        candidates.add(d);
        d = path.dirname(d);
      }
    }
    for (const d of this.plan.emptyDirs) candidates.add(d);
    // De la más profunda a la menos profunda
    const sorted = [...candidates].sort((a, b) => b.length - a.length);
    let removed = 0;
    for (const d of sorted) {
      if (d.toLowerCase() === root) continue;
      try {
        const entries = await fsp.readdir(d);
        if (entries.length > 0) continue;
        await fsp.rmdir(d);
        await this.journal.write({ type: 'rmdir', path: d });
        removed++;
      } catch {
        /* no estaba vacía o no se pudo: se deja */
      }
    }
    return removed;
  }

  async run(): Promise<ExecutionResult> {
    const started = Date.now();
    const ops = this.plan.units.flatMap((u) => u.ops);
    for (const op of ops) if (op.kind !== 'trash') this.pendingSources.add(op.from.toLowerCase());

    await this.journal.open();
    await this.journal.write({
      type: 'header',
      id: this.journalId,
      root: this.plan.root,
      createdAt: Date.now(),
      total: ops.length,
    });

    const results: OpResult[] = [];
    let processed = 0;
    let lastEmit = 0;
    const emit = (message: string, force = false) => {
      const now = Date.now();
      if (!force && now - lastEmit < 80) return;
      lastEmit = now;
      this.opts.onProgress?.({ phase: 'execute', current: processed, total: ops.length, message });
    };

    let queue = [...ops];
    let cancelled = false;
    for (let pass = 0; pass < 4 && queue.length; pass++) {
      const deferred: PlanOp[] = [];
      for (const op of queue) {
        if (this.opts.signal?.cancelled) {
          cancelled = true;
          break;
        }
        emit(path.basename(op.from));
        let r: OpResult | 'defer';
        try {
          r = await this.runOp(op);
        } catch (e) {
          r = { opId: op.id, status: 'failed', from: op.from, to: op.to, message: friendly(errCode(e)) };
        }
        if (r === 'defer') {
          deferred.push(op);
          continue;
        }
        results.push(r);
        processed++;
      }
      if (cancelled) break;
      if (deferred.length && deferred.length === queue.length) {
        // Ciclo (A->B y B->A): se aparta temporalmente el primero
        const op = deferred[0];
        const tmp = `${op.from}.mover-${Date.now()}`;
        try {
          await fsp.rename(op.from, tmp);
          await this.journal.write({ type: 'move', from: op.from, to: tmp });
          this.pendingSources.delete(op.from.toLowerCase());
          this.pendingSources.add(tmp.toLowerCase());
          deferred[0] = { ...op, from: tmp };
        } catch {
          /* se intentará igual en la siguiente vuelta */
        }
      }
      queue = deferred;
    }
    for (const op of queue) {
      if (cancelled) break;
      results.push({ opId: op.id, status: 'skipped', from: op.from, to: op.to, message: 'El destino estaba ocupado' });
    }

    // Segundo intento para archivos que estaban abiertos en otro programa
    const busy = results.filter((r) => r.status === 'skipped' && r.message?.includes('abierto'));
    if (busy.length && !cancelled) {
      emit('Reintentando archivos que estaban en uso...', true);
      await sleep(1500);
      for (const r of busy) {
        const op = ops.find((o) => o.id === r.opId);
        if (!op) continue;
        const again = await this.runOp(op);
        if (again !== 'defer' && (again.status === 'ok' || again.status === 'fixed')) {
          Object.assign(r, again, { status: 'fixed', message: 'Estaba en uso; se movió al reintentar' });
        }
      }
    }

    this.opts.onProgress?.({ phase: 'cleanup', current: processed, total: ops.length, message: 'Eliminando carpetas vacías...' });
    const movedSources = results.filter((r) => r.status === 'ok' || r.status === 'fixed').map((r) => r.from);
    const removedDirs = cancelled ? 0 : await this.cleanupDirs(movedSources);

    const summary = {
      done: results.filter((r) => r.status === 'ok').length,
      fixed: results.filter((r) => r.status === 'fixed').length,
      skipped: results.filter((r) => r.status === 'skipped').length,
      failed: results.filter((r) => r.status === 'failed').length,
    };
    await this.journal.write({ type: 'end', ...summary, cancelled });
    await this.journal.close();
    this.opts.onProgress?.({ phase: 'done', current: ops.length, total: ops.length, message: 'Listo' });

    return {
      journalId: this.journalId,
      root: this.plan.root,
      ...summary,
      removedDirs,
      durationMs: Date.now() - started,
      issues: results.filter((r) => r.status !== 'ok'),
      cancelled,
    };
  }
}

export async function executePlan(plan: Plan, opts: ExecuteOptions): Promise<ExecutionResult> {
  return new Executor(plan, opts).run();
}

// ---------------------------------------------------------------------------
// Historial y deshacer

async function readJournal(file: string): Promise<JournalLine[]> {
  const text = await fsp.readFile(file, 'utf8');
  const lines: JournalLine[] = [];
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try {
      lines.push(JSON.parse(l));
    } catch {
      /* línea incompleta (corte de luz): se ignora */
    }
  }
  return lines;
}

export async function listHistory(journalDir: string): Promise<HistoryEntry[]> {
  let files: string[] = [];
  try {
    files = (await fsp.readdir(journalDir)).filter((f) => f.endsWith('.jsonl'));
  } catch {
    return [];
  }
  const out: HistoryEntry[] = [];
  for (const f of files) {
    const lines = await readJournal(path.join(journalDir, f));
    const header = lines.find((l) => l.type === 'header') as Extract<JournalLine, { type: 'header' }> | undefined;
    if (!header) continue;
    const moves = lines.filter((l) => l.type === 'move').length;
    const end = lines.find((l) => l.type === 'end') as Extract<JournalLine, { type: 'end' }> | undefined;
    const undone = lines.some((l) => l.type === 'undone');
    const summary = end
      ? `${moves} archivos movidos${end.fixed ? `, ${end.fixed} arreglados solos` : ''}${end.skipped + end.failed ? `, ${end.skipped + end.failed} sin mover` : ''}`
      : `${moves} archivos movidos (interrumpido)`;
    out.push({ id: header.id, root: header.root, createdAt: header.createdAt, ops: moves, undone, summary });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

export async function undoJournal(
  journalDir: string,
  id: string,
  onProgress?: (e: ProgressEvent) => void,
): Promise<{ restored: number; failed: number; messages: string[] }> {
  const file = path.join(journalDir, `${id}.jsonl`);
  const lines = await readJournal(file);
  if (lines.some((l) => l.type === 'undone')) return { restored: 0, failed: 0, messages: ['Ya se había deshecho'] };
  const reversed = lines.filter((l) => l.type === 'move' || l.type === 'mkdir' || l.type === 'rmdir').reverse();
  let restored = 0;
  let failed = 0;
  const messages: string[] = [];
  const total = reversed.length;
  let i = 0;
  for (const l of reversed) {
    i++;
    if (i % 10 === 0) onProgress?.({ phase: 'undo', current: i, total, message: 'Deshaciendo cambios...' });
    try {
      if (l.type === 'move') {
        if (!(await exists(l.to))) {
          failed++;
          messages.push(`No se encontró ${path.basename(l.to)}`);
          continue;
        }
        await fsp.mkdir(path.dirname(l.from), { recursive: true });
        let back = l.from;
        const caseOnly = back.toLowerCase() === l.to.toLowerCase();
        if (caseOnly) {
          const tmp = `${l.to}.tmp-${Date.now()}`;
          await fsp.rename(l.to, tmp);
          await fsp.rename(tmp, back);
          restored++;
          continue;
        }
        if (await exists(back)) back = await uniquePath(back, new Set());
        await fsp.rename(l.to, back);
        restored++;
      } else if (l.type === 'rmdir') {
        await fsp.mkdir(l.path, { recursive: true });
      } else if (l.type === 'mkdir') {
        try {
          const entries = await fsp.readdir(l.path);
          if (entries.length === 0) await fsp.rmdir(l.path);
        } catch {
          /* ya no existe */
        }
      }
    } catch (e) {
      failed++;
      messages.push(`${path.basename((l as { to?: string; path?: string }).to ?? (l as { path?: string }).path ?? '')}: ${friendly(errCode(e))}`);
    }
  }
  const trashed = lines.filter((l) => l.type === 'trash').length;
  if (trashed) messages.push(`${trashed} archivo(s) basura siguen en la Papelera de reciclaje`);
  await fsp.appendFile(file, `${JSON.stringify({ type: 'undone', at: Date.now(), restored, failed })}\n`);
  onProgress?.({ phase: 'done', current: total, total, message: 'Listo' });
  return { restored, failed, messages };
}
