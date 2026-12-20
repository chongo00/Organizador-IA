// Carpetas que ya estaban ordenadas y reciben archivos nuevos: lo ordenado no se toca,
// lo nuevo entra en su carpeta y cada serie incompleta recibe su aviso de episodios.

import { promises as fsp } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { executePlan, undoJournal } from './executor';
import { analyzeFolder } from './index';
import { parseName } from './parse';
import { DEFAULT_OPTIONS, type Plan, type PlanOp } from './types';

let tmp: string;
beforeEach(async () => {
  tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'sortify-reorg-'));
});
afterEach(async () => {
  await fsp.rm(tmp, { recursive: true, force: true });
});

async function makeTree(root: string, files: Array<string | [string, string]>) {
  for (const f of files) {
    const [rel, content] = typeof f === 'string' ? [f, f] : f;
    const p = path.join(root, rel);
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, content);
  }
}

async function listAll(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listAll(p, base)));
    else out.push(path.relative(base, p).replace(/\\/g, '/'));
  }
  return out.sort();
}

const NO_NOTE = { ...DEFAULT_OPTIONS, missingEpisodesNote: false };
const rel = (plan: Plan, p: string) => path.relative(plan.root, p).replace(/\\/g, '/');
function moves(plan: Plan): Record<string, string> {
  const out: Record<string, string> = {};
  for (const op of plan.units.flatMap((u) => u.ops)) if (op.kind === 'move' || op.kind === 'move-dir') out[rel(plan, op.from)] = rel(plan, op.to);
  return out;
}

describe('nombres que pone el propio programa', () => {
  it.each([
    ['Kaze no Michi - S01E07.5', { season: 1, episode: 7, episodeLabel: '07.5' }],
    ['Los Viajeros - S01E10 (versión 2)', { title: 'Los Viajeros', episode: 10, version: 2 }],
    ['Ciudad Norte - S01E01.es.2', { title: 'Ciudad Norte', episode: 1, language: 'es' }],
    ['Ciudad Norte - S01E01.es-419', { episode: 1, language: 'es-419' }],
    ['Nosferatu (1922).es.2', { title: 'Nosferatu', year: 1922, language: 'es' }],
  ])('%s', (stem, expected) => {
    expect(parseName(stem)).toMatchObject(expected);
  });
});

describe('carpeta ya ordenada que recibe archivos nuevos', () => {
  const ORDENADO = [
    'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E01.mkv',
    'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E01.es.srt',
    'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E01.es.2.srt',
    'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E01.srt',
    'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E02.mkv',
    'Series/Ciudad Norte/Temporada 2/Ciudad Norte - S02E01 - El puerto.mkv',
    'Series/Los Viajeros/Temporada 1/Los Viajeros - S01E10.mkv',
    'Series/Los Viajeros/Temporada 1/Los Viajeros - S01E10 (versión 2).mkv',
    'Anime/Kaze no Michi/Temporada 1/Kaze no Michi - S01E06.mkv',
    'Anime/Kaze no Michi/Temporada 1/Kaze no Michi - S01E07.mkv',
    'Anime/Kaze no Michi/Temporada 1/Kaze no Michi - S01E07.5.mkv',
    'Películas/Nosferatu (1922)/Nosferatu (1922).mkv',
    'Películas/Nosferatu (1922)/Nosferatu (1922).es.srt',
    'Películas/El Viaje (Colección)/El Viaje (2012)/El Viaje (2012).mkv',
    'Películas/El Viaje (Colección)/El Viaje 2 (2015)/El Viaje 2 (2015).mkv',
  ];

  it('no renombra nada de lo que ya estaba ordenado', async () => {
    await makeTree(tmp, ORDENADO);
    const plan = await analyzeFolder(tmp, { options: NO_NOTE });
    expect(moves(plan)).toEqual({});
    expect(plan.stats.unchanged).toBe(ORDENADO.length);
  });

  it('lleva cada archivo nuevo a la carpeta que ya existía', async () => {
    await makeTree(tmp, [
      ...ORDENADO,
      'Ciudad.Norte.S02E02.720p.WEB.mkv',
      'Ciudad.Norte.S02E02.720p.WEB.es.srt',
      'Ciudad.Norte.S03E01.La.vuelta.1080p.mkv',
      'Ciudad.Norte.S01E01.en.srt',
      'Los.Viajeros.S01E11.mkv',
      ['Los.Viajeros.S01E10.1080p.mkv', 'otra version distinta'],
      'Kaze no Michi - 08.mp4',
      'Nosferatu.1922.en.srt',
      'El.Viaje.3.2019.1080p.mkv',
      // Metidos dentro de la carpeta de la serie: temporada nueva sin carpeta y una subcarpeta mezclada
      'Series/Ciudad Norte/Ciudad.Norte.S03E02.mkv',
      'Series/Ciudad Norte/descarga/Ciudad.Norte.S01E03.mkv',
      'Series/Ciudad Norte/descarga/Los.Viajeros.S01E12.mkv',
      // Carpeta que solo tiene subtítulos de la serie
      'Subs Ciudad Norte/Ciudad.Norte.S01E02.spa.srt',
    ]);
    const plan = await analyzeFolder(tmp, { options: NO_NOTE });
    expect(moves(plan)).toEqual({
      'Ciudad.Norte.S02E02.720p.WEB.mkv': 'Series/Ciudad Norte/Temporada 2/Ciudad Norte - S02E02.mkv',
      'Ciudad.Norte.S02E02.720p.WEB.es.srt': 'Series/Ciudad Norte/Temporada 2/Ciudad Norte - S02E02.es.srt',
      'Ciudad.Norte.S03E01.La.vuelta.1080p.mkv': 'Series/Ciudad Norte/Temporada 3/Ciudad Norte - S03E01 - La vuelta.mkv',
      'Ciudad.Norte.S01E01.en.srt': 'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E01.en.srt',
      'Los.Viajeros.S01E11.mkv': 'Series/Los Viajeros/Temporada 1/Los Viajeros - S01E11.mkv',
      'Los.Viajeros.S01E10.1080p.mkv': 'Series/Los Viajeros/Temporada 1/Los Viajeros - S01E10 (versión 3).mkv',
      'Kaze no Michi - 08.mp4': 'Anime/Kaze no Michi/Temporada 1/Kaze no Michi - S01E08.mp4',
      'Nosferatu.1922.en.srt': 'Películas/Nosferatu (1922)/Nosferatu (1922).en.srt',
      'El.Viaje.3.2019.1080p.mkv': 'Películas/El Viaje (Colección)/El Viaje 3 (2019)/El Viaje 3 (2019).mkv',
      'Series/Ciudad Norte/Ciudad.Norte.S03E02.mkv': 'Series/Ciudad Norte/Temporada 3/Ciudad Norte - S03E02.mkv',
      'Series/Ciudad Norte/descarga/Ciudad.Norte.S01E03.mkv': 'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E03.mkv',
      'Series/Ciudad Norte/descarga/Los.Viajeros.S01E12.mkv': 'Series/Los Viajeros/Temporada 1/Los Viajeros - S01E12.mkv',
      'Subs Ciudad Norte/Ciudad.Norte.S01E02.spa.srt': 'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E02.es.srt',
    });
  });

  it('después de ordenar, una segunda pasada no propone nada', async () => {
    await makeTree(tmp, [...ORDENADO, 'Ciudad.Norte.S03E01.mkv', 'Ciudad.Norte.S01E01.en.srt', ['Los.Viajeros.S01E10.mkv', 'otra']]);
    const journalDir = path.join(tmp, '..', `${path.basename(tmp)}-historial`);
    const res = await executePlan(await analyzeFolder(tmp, { options: NO_NOTE }), { journalDir, retryDelays: [1] });
    expect(res.skipped + res.failed).toBe(0);
    const again = await analyzeFolder(tmp, { options: NO_NOTE });
    expect(again.units.flatMap((u) => u.ops)).toEqual([]);
    await fsp.rm(journalDir, { recursive: true, force: true });
  });
});

describe('ejecutor con cadenas y ciclos', () => {
  it('completa cadenas largas y ciclos sin dejar nombres provisionales', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `f${String(i).padStart(2, '0')}.txt`);
    await makeTree(tmp, names.map((n) => [n, n] as [string, string]));
    const op = (id: string, from: string, to: string): PlanOp => ({ id, kind: 'move', from: path.join(tmp, from), to: path.join(tmp, to), size: 1 });
    // Cadena f00 -> nuevo, f01 -> f00, f02 -> f01... dada en orden inverso (el peor caso)
    const chain = names.slice(0, 9).map((n, i) => (i === 0 ? op('c0', n, 'nuevo.txt') : op(`c${i}`, n, names[i - 1]))).reverse();
    // Ciclo de tres: f09 -> f10 -> f11 -> f09
    const cycle = [op('y1', names[9], names[10]), op('y2', names[10], names[11]), op('y3', names[11], names[9])];
    const plan: Plan = {
      id: 'cadenas',
      root: tmp,
      rootName: 'cadenas',
      createdAt: Date.now(),
      profile: { type: 'mixed' },
      units: [{ id: 'u', kind: 'file-group', category: 'otros', title: 'cadenas', destRel: '', unchanged: 0, ops: [...chain, ...cycle] }],
      emptyDirs: [],
      stats: { files: 0, bytes: 0, ops: 0, renamed: 0, unchanged: 0, junk: 0, duplicates: 0, notes: 0 },
      warnings: [],
    };
    const journalDir = path.join(tmp, '..', `${path.basename(tmp)}-historial`);
    const res = await executePlan(plan, { journalDir, retryDelays: [1] });
    expect(res.skipped + res.failed).toBe(0);
    const read = (n: string) => fsp.readFile(path.join(tmp, n), 'utf8');
    expect(await read('nuevo.txt')).toBe('f00.txt');
    expect(await read('f00.txt')).toBe('f01.txt');
    expect(await read('f07.txt')).toBe('f08.txt');
    expect(await read('f10.txt')).toBe('f09.txt');
    expect(await read('f09.txt')).toBe('f11.txt');
    expect((await fsp.readdir(tmp)).filter((n) => n.includes('.mover-'))).toEqual([]);
    await undoJournal(journalDir, res.journalId);
    for (const n of names) expect(await read(n)).toBe(n);
    expect((await fsp.readdir(tmp)).filter((n) => n.includes('.mover-'))).toEqual([]);
    await fsp.rm(journalDir, { recursive: true, force: true });
  });
});

describe('aviso de episodios que faltan', () => {
  const NOTE = 'Series/Ciudad Norte/Faltan episodios.txt';

  it('lo escribe, lo actualiza, lo borra cuando ya no falta nada y se puede deshacer', async () => {
    await makeTree(tmp, [
      'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E01.mkv',
      'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E02.mkv',
      'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E05.mkv',
      'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E05.5.mkv',
      'Series/Ciudad Norte/Temporada 3/Ciudad Norte - S03E02.mkv',
      'Series/Los Viajeros/Temporada 1/Los Viajeros - S01E01.mkv',
      'Series/Los Viajeros/Temporada 1/Los Viajeros - S01E02.mkv',
    ]);
    const journalDir = path.join(tmp, '..', `${path.basename(tmp)}-historial`);
    const run = async () => executePlan(await analyzeFolder(tmp, { options: DEFAULT_OPTIONS }), { journalDir, retryDelays: [1] });

    const first = await analyzeFolder(tmp, { options: DEFAULT_OPTIONS });
    expect(first.stats.ops).toBe(0);
    expect(first.stats.notes).toBe(1);
    const unit = first.units.find((u) => u.title === 'Ciudad Norte')!;
    expect(unit.missing).toBe('faltan 3 episodios, falta 1 temporada');
    const res = await executePlan(first, { journalDir, retryDelays: [1] });
    expect(res).toMatchObject({ done: 0, notes: 1, skipped: 0, failed: 0 });
    const text = await fsp.readFile(path.join(tmp, NOTE), 'utf8');
    expect(text).toContain('Temporada 1: S01E03, S01E04');
    expect(text).toContain('Temporada 2: toda la temporada');
    expect(text).toContain('Temporada 3: S03E01');
    expect(text).not.toContain('S01E05');
    expect(await listAll(path.join(tmp, 'Series/Los Viajeros'))).not.toContain('Faltan episodios.txt');

    // Sin cambios: no se vuelve a escribir y el aviso no se trata como un documento suelto
    const same = await analyzeFolder(tmp, { options: DEFAULT_OPTIONS });
    expect(same.units.flatMap((u) => u.ops)).toEqual([]);

    // Llega el episodio 3: el aviso se actualiza
    await makeTree(tmp, ['Ciudad.Norte.S01E03.mkv']);
    await run();
    const updated = await fsp.readFile(path.join(tmp, NOTE), 'utf8');
    expect(updated).toContain('Temporada 1: S01E04');
    expect(updated).not.toContain('S01E03');

    // Llega todo lo que faltaba: el aviso se borra solo
    await makeTree(tmp, ['Ciudad.Norte.S01E04.mkv', 'Ciudad.Norte.S02E01.mkv', 'Ciudad.Norte.S03E01.mkv']);
    const last = await run();
    expect(await listAll(tmp)).not.toContain(NOTE);

    // Deshacer el último paso devuelve el aviso como estaba
    await undoJournal(journalDir, last.journalId);
    expect(await fsp.readFile(path.join(tmp, NOTE), 'utf8')).toBe(updated);
    await fsp.rm(journalDir, { recursive: true, force: true });
  });

  it('no escribe nada si la opción está apagada', async () => {
    await makeTree(tmp, ['Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E01.mkv', 'Series/Ciudad Norte/Temporada 1/Ciudad Norte - S01E04.mkv']);
    const plan = await analyzeFolder(tmp, { options: NO_NOTE });
    expect(plan.stats.notes).toBe(0);
  });
});
