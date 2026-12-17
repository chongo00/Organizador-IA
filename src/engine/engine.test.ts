import { spawn } from 'child_process';
import { promises as fsp } from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseHints } from './ai';
import { executePlan, listHistory, undoJournal } from './executor';
import { analyzeFolder } from './index';
import { parseName } from './parse';
import { detectProvider } from '../shared/providers';
import { DEFAULT_OPTIONS, type Plan, type PlanOp } from './types';

let tmp: string;
beforeAll(async () => {
  tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'organizador-'));
});
afterAll(async () => {
  await fsp.rm(tmp, { recursive: true, force: true });
});

async function makeTree(root: string, files: string[]) {
  for (const rel of files) {
    const p = path.join(root, rel);
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, rel);
  }
}

function moves(plan: Plan): Record<string, string> {
  const out: Record<string, string> = {};
  for (const op of plan.units.flatMap((u) => u.ops)) {
    out[path.relative(plan.root, op.from).replace(/\\/g, '/')] = op.to ? path.relative(plan.root, op.to).replace(/\\/g, '/') : '(papelera)';
  }
  return out;
}

describe('nombres de archivo', () => {
  it.each([
    ['Interstellar.2014.1080p.BluRay.x264-[@cinema_hd]', { title: 'Interstellar', year: 2014 }],
    ['Blue Mountain State S03E12 The Corn Field Part I', { title: 'Blue Mountain State', season: 3, episode: 12 }],
    ['01x05-¡El-Enchiridion_-Hora-de-Aventura', { season: 1, episode: 5 }],
    ['Youkoso_Jitsuryoku_Shijou_Shugi_no_Kyoushitsu_e_4th_Season_Episodio (2)', { season: 4, episode: 2 }],
    ['Colony.A.K.A.Gunche.2015', { year: 2015 }],
    ['Scary Movie 3 (2003)', { title: 'Scary Movie 3', year: 2003 }],
    ['GOAT (2026) WEB-DL', { title: 'GOAT', year: 2026 }],
  ])('%s', (stem, expected) => {
    expect(parseName(stem)).toMatchObject(expected);
  });

  it('número suelto como posible episodio', () => {
    expect(parseName('Hunter x Hunter 03').numbered).toMatchObject({ title: 'Hunter x Hunter', number: 3 });
  });
});

describe('plan sin IA', () => {
  it('carpeta de películas: cada película a su carpeta', async () => {
    const root = path.join(tmp, 'Películas');
    await makeTree(root, [
      'Interstellar.2014.1080p.BluRay.x264-[@cinema_hd].mkv',
      'Interstellar.2014.1080p.BluRay.x264-[@cinema_hd].es.srt',
      'Ted (2012) 1080p.mp4',
      'Ted 2 (2015) [WEB-DL 1080p] Latino.mp4',
      'Thumbs.db',
    ]);
    const plan = await analyzeFolder(root, { options: DEFAULT_OPTIONS });
    expect(plan.profile).toMatchObject({ type: 'dedicated', category: 'peliculas' });
    expect(moves(plan)).toEqual({
      'Interstellar.2014.1080p.BluRay.x264-[@cinema_hd].mkv': 'Interstellar (2014)/Interstellar (2014).mkv',
      'Interstellar.2014.1080p.BluRay.x264-[@cinema_hd].es.srt': 'Interstellar (2014)/Interstellar (2014).es.srt',
      'Ted (2012) 1080p.mp4': 'Ted (Colección)/Ted (2012)/Ted (2012).mp4',
      'Ted 2 (2015) [WEB-DL 1080p] Latino.mp4': 'Ted (Colección)/Ted 2 (2015)/Ted 2 (2015).mp4',
      'Thumbs.db': '(papelera)',
    });
  });

  it('carpeta mixta: agrupa cada cosa y luego por tipo', async () => {
    const root = path.join(tmp, 'descargas');
    await makeTree(root, [
      'HUNTER -X- HUNTER/Hunter x Hunter 01.mp4',
      'HUNTER -X- HUNTER/Hunter x Hunter 02.mp4',
      'HUNTER -X- HUNTER/Hunter x Hunter 03.mp4',
      'Blue Mountain State S01E01 Pilot.mkv',
      'Blue Mountain State S01E02.mkv',
      'Blue Mountain State S02E01.mkv',
      'Avatar.2009.720p.BluRay.mkv',
      'video_2026-04-17_21-04-55.mp4',
    ]);
    const m = moves(await analyzeFolder(root, { options: DEFAULT_OPTIONS }));
    expect(m['HUNTER -X- HUNTER/Hunter x Hunter 03.mp4']).toBe('Anime/Hunter x Hunter/Hunter x Hunter - S01E03.mp4');
    expect(m['Blue Mountain State S01E01 Pilot.mkv']).toBe('Series/Blue Mountain State/Temporada 1/Blue Mountain State - S01E01 - Pilot.mkv');
    expect(m['Blue Mountain State S02E01.mkv']).toBe('Series/Blue Mountain State/Temporada 2/Blue Mountain State - S02E01.mkv');
    expect(m['Avatar.2009.720p.BluRay.mkv']).toBe('Películas/Avatar (2009)/Avatar (2009).mkv');
    expect(m['video_2026-04-17_21-04-55.mp4']).toBe('Videos/video_2026-04-17_21-04-55.mp4');
  });

  it('no organiza un disco completo', async () => {
    await expect(analyzeFolder(path.parse(tmp).root, { options: DEFAULT_OPTIONS })).rejects.toThrow(/disco completo/);
  });
});

describe('ejecutor', () => {
  function lockFile(p: string, ms: number): Promise<void> {
    return new Promise((resolve) => {
      const ps = spawn('powershell', [
        '-NoProfile',
        '-Command',
        `$f=[System.IO.File]::Open('${p.replace(/'/g, "''")}','Open','Read','None'); Write-Output 'LOCKED'; Start-Sleep -Milliseconds ${ms}; $f.Close()`,
      ]);
      ps.stdout.on('data', (d) => String(d).includes('LOCKED') && resolve());
      ps.on('error', () => resolve());
    });
  }

  it('se recupera solo de los problemas comunes y se puede deshacer', async () => {
    const root = path.join(tmp, 'casos');
    const journalDir = path.join(tmp, 'historial');
    await makeTree(root, ['Películas/Matrix (1999)/Matrix (1999).mkv', 'Películas/Película X/Película X.mkv']);
    const w = (rel: string, c: string) => fsp.writeFile(path.join(root, rel), c);
    await w('Películas/Matrix (1999)/Matrix (1999).mkv', 'OTRA');
    await w('Películas/Película X/Película X.mkv', 'IGUAL');
    await w('solo lectura.mkv', 'RO');
    await fsp.chmod(path.join(root, 'solo lectura.mkv'), 0o444);
    await w('ocupado.mkv', 'LOCK');
    await w('matrix.mkv', 'M');
    await w('copia exacta.mkv', 'IGUAL');
    await w('a.txt', 'A');
    await w('b.txt', 'B');
    await w('minusculas.txt', 'CASE');
    await w('largo.txt', 'L');

    const op = (id: string, from: string, to: string): PlanOp => ({ id, kind: 'move', from: path.join(root, from), to: path.join(root, to), size: 1 });
    const plan: Plan = {
      id: 'casos',
      root,
      rootName: 'casos',
      createdAt: Date.now(),
      profile: { type: 'mixed' },
      units: [
        {
          id: 'u',
          kind: 'file-group',
          category: 'otros',
          title: 'casos',
          destRel: '',
          unchanged: 0,
          ops: [
            op('ro', 'solo lectura.mkv', 'Películas/Solo Lectura/Solo Lectura.mkv'),
            op('busy', 'ocupado.mkv', 'Películas/Ocupado/Ocupado.mkv'),
            op('exists', 'matrix.mkv', 'Películas/Matrix (1999)/Matrix (1999).mkv'),
            op('dup', 'copia exacta.mkv', 'Películas/Película X/Película X.mkv'),
            op('swapA', 'a.txt', 'b.txt'),
            op('swapB', 'b.txt', 'a.txt'),
            op('case', 'minusculas.txt', 'MINUSCULAS.txt'),
            op('gone', 'no existe.mkv', 'Películas/No existe.mkv'),
            op('long', 'largo.txt', `${'Carpeta larga '.repeat(8)}/${'Nombre muy largo '.repeat(14)}.txt`),
          ],
        },
      ],
      emptyDirs: [],
      stats: { files: 0, bytes: 0, ops: 0, renamed: 0, unchanged: 0, junk: 0, duplicates: 0 },
      warnings: [],
    };
    if (process.platform === 'win32') await lockFile(path.join(root, 'ocupado.mkv'), 1200);
    const res = await executePlan(plan, { journalDir, retryDelays: [100, 300, 600, 1000, 1500] });
    const read = (rel: string) => fsp.readFile(path.join(root, rel), 'utf8').catch(() => null);

    expect(res.failed).toBe(0);
    expect(await read('Películas/Solo Lectura/Solo Lectura.mkv')).toBe('RO');
    expect(await read('Películas/Ocupado/Ocupado.mkv')).toBe('LOCK');
    expect(await read('Películas/Matrix (1999)/Matrix (1999).mkv')).toBe('OTRA');
    expect(await read('Películas/Matrix (1999)/Matrix (1999) (2).mkv')).toBe('M');
    expect(await read('Duplicados/copia exacta.mkv')).toBe('IGUAL');
    expect(await read('a.txt')).toBe('B');
    expect(await read('b.txt')).toBe('A');
    expect(await fsp.readdir(root)).toContain('MINUSCULAS.txt');
    expect(res.issues.find((i) => i.opId === 'gone')?.status).toBe('skipped');
    const long = res.issues.find((i) => i.opId === 'long');
    expect(long?.status).toBe('fixed');
    expect(long!.to.length).toBeLessThanOrEqual(250);

    const [h] = await listHistory(journalDir);
    expect(h.id).toBe(res.journalId);
    await undoJournal(journalDir, res.journalId);
    expect(await read('a.txt')).toBe('A');
    expect(await read('solo lectura.mkv')).toBe('RO');
    expect(await read('ocupado.mkv')).toBe('LOCK');
    expect(await read('copia exacta.mkv')).toBe('IGUAL');
    expect(await read('largo.txt')).toBe('L');
    expect(await fsp.readdir(root)).toContain('minusculas.txt');
    expect((await listHistory(journalDir))[0].undone).toBe(true);
  }, 30_000);
});

describe('IA', () => {
  it('lee respuestas aunque vengan con texto extra o cortadas', () => {
    expect(parseHints('```json\n{"items":[{"id":"m1","title":"A","year":0,"type":"series","collection":""}]}\n```')).toHaveLength(1);
    expect(parseHints('Aquí tienes: [{"id":"s1","title":"Hunter x Hunter","year":0,"type":"anime","collection":""}]')).toHaveLength(1);
    expect(parseHints('{"items":[{"id":"m1","title":"A","year":2001,"type":"movie","collection":""},{"id":"m2","ti')).toHaveLength(1);
    expect(parseHints('nada')).toHaveLength(0);
  });
  it('reconoce el proveedor por la clave', () => {
    expect(detectProvider(' AIzaXX')).toBe('gemini');
    expect(detectProvider('nvapi-x')).toBe('nvidia');
    expect(detectProvider('sk-ant-api03-x')).toBe('claude');
    expect(detectProvider('xyz')).toBeUndefined();
  });
});
