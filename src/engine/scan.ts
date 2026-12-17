// Recorrido de carpetas: construye un árbol con todos los archivos y detecta carpetas
// que deben moverse completas (programas, proyectos de código).

import { promises as fsp } from 'fs';
import path from 'path';
import { PROJECT_MARKER_EXT, PROJECT_MARKERS, SKIP_DIRS, VIDEO_EXT } from './constants';
import type { DirNode, FileEntry } from './types';

export interface ScanOptions {
  maxDepth?: number;
  onProgress?: (files: number, currentDir: string) => void;
  signal?: { cancelled: boolean };
}

function splitExt(name: string): { stem: string; ext: string } {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return { stem: name, ext: '' };
  const ext = name.slice(idx + 1).toLowerCase();
  if (ext.length > 8 || /\s/.test(ext)) return { stem: name, ext: '' };
  return { stem: name.slice(0, idx), ext };
}

export async function scanFolder(root: string, opts: ScanOptions = {}): Promise<DirNode> {
  const maxDepth = opts.maxDepth ?? 14;
  let fileCount = 0;
  let lastReport = 0;

  async function walk(abs: string, rel: string, depth: number): Promise<DirNode> {
    const node: DirNode = {
      abs,
      rel,
      name: rel ? path.basename(abs) : path.basename(abs) || abs,
      files: [],
      dirs: [],
      totalFiles: 0,
      totalSize: 0,
      hasVideo: false,
    };
    if (opts.signal?.cancelled) return node;

    let entries: import('fs').Dirent[];
    try {
      entries = await fsp.readdir(abs, { withFileTypes: true });
    } catch {
      return node; // sin permisos: se deja como está
    }

    const names = new Set(entries.map((e) => e.name.toLowerCase()));
    const isProject =
      depth > 0 &&
      ([...names].some((n) => PROJECT_MARKERS.has(n)) ||
        entries.some((e) => e.isFile() && PROJECT_MARKER_EXT.has(splitExt(e.name).ext)));
    if (isProject) {
      node.bundle = 'proyectos';
      return node;
    }

    const exeCount = entries.filter((e) => e.isFile() && /\.(exe|dll)$/i.test(e.name)).length;
    const hasDll = entries.some((e) => e.isFile() && /\.dll$/i.test(e.name));
    const hasVideoHere = entries.some((e) => e.isFile() && VIDEO_EXT.has(splitExt(e.name).ext));
    if (depth > 0 && !hasVideoHere && ((hasDll && exeCount >= 2) || names.has('setup.exe') || names.has('unins000.exe'))) {
      node.bundle = 'programas';
      return node;
    }

    for (const entry of entries) {
      if (opts.signal?.cancelled) break;
      const childAbs = path.join(abs, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
        if (depth + 1 > maxDepth) continue;
        const child = await walk(childAbs, childRel, depth + 1);
        node.dirs.push(child);
        node.totalFiles += child.totalFiles;
        node.totalSize += child.totalSize;
        if (child.hasVideo) node.hasVideo = true;
      } else if (entry.isFile()) {
        let size = 0;
        let mtimeMs = 0;
        try {
          const st = await fsp.stat(childAbs);
          size = st.size;
          mtimeMs = st.mtimeMs;
        } catch {
          continue;
        }
        const { stem, ext } = splitExt(entry.name);
        const file: FileEntry = { abs: childAbs, rel: childRel, name: entry.name, ext, stem, size, mtimeMs };
        node.files.push(file);
        node.totalFiles++;
        node.totalSize += size;
        if (VIDEO_EXT.has(ext)) node.hasVideo = true;
        fileCount++;
        const now = Date.now();
        if (opts.onProgress && now - lastReport > 120) {
          lastReport = now;
          opts.onProgress(fileCount, rel || node.name);
        }
      }
    }
    return node;
  }

  const rootNode = await walk(root, '', 0);
  opts.onProgress?.(fileCount, '');
  return rootNode;
}

/** Recorre todos los archivos de un árbol */
export function* allFiles(node: DirNode): Generator<FileEntry> {
  for (const f of node.files) yield f;
  for (const d of node.dirs) yield* allFiles(d);
}
