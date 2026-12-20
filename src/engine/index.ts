// Punto de entrada del motor: analizar una carpeta (con IA opcional) y ejecutar el plan.

import { promises as fsp } from 'fs';
import path from 'path';
import { L } from '../shared/i18n';
import { getAiHints, PROVIDERS, type AiConfig } from './ai';
import { aiCandidates, applyAiHints, collect, layout } from './planner';
import { scanFolder } from './scan';
import type { OrganizeOptions, Plan, ProgressEvent } from './types';

export { executePlan, listHistory, undoJournal } from './executor';
export { detectProvider, listModels, PROVIDERS, testConnection } from './ai';
export type { AiConfig, AiProviderId } from './ai';
export * from './types';

export interface AnalyzeOptions {
  options: OrganizeOptions;
  ai?: AiConfig | null;
  onProgress?: (e: ProgressEvent) => void;
  signal?: { cancelled: boolean };
}

export async function analyzeFolder(root: string, opts: AnalyzeOptions): Promise<Plan> {
  const abs = path.resolve(root);
  const st = await fsp.stat(abs).catch(() => null);
  if (!st?.isDirectory()) throw new Error('La carpeta no existe o no se puede abrir');
  if (path.parse(abs).root === abs) throw new Error('Por seguridad no se organiza un disco completo; elige una carpeta dentro del disco');

  const emit = opts.onProgress ?? (() => {});
  emit({ phase: 'scan', current: 0, total: 0, message: L('Leyendo carpetas...', 'Reading folders...') });
  const tree = await scanFolder(abs, {
    signal: opts.signal,
    onProgress: (n, dir) => emit({ phase: 'scan', current: n, total: 0, message: path.basename(dir) || dir }),
  });
  if (opts.signal?.cancelled) throw new Error('Cancelado');

  emit({ phase: 'plan', current: 0, total: 0, message: L('Reconociendo películas, series y episodios...', 'Recognizing movies, series and episodes...') });
  const c = collect(abs, tree);

  let aiInfo: Plan['ai'];
  if (opts.ai?.apiKey || opts.ai?.provider === 'openai') {
    const cfg = opts.ai;
    const cands = aiCandidates(c);
    if (cands.length) {
      const ctl = new AbortController();
      const timer = setInterval(() => opts.signal?.cancelled && ctl.abort(), 300);
      emit({ phase: 'ai', current: 0, total: cands.length, message: L(`Consultando ${PROVIDERS[cfg.provider].label}...`, `Asking ${PROVIDERS[cfg.provider].label}...`) });
      try {
        const r = await getAiHints(cands, cfg, (done, total) => emit({ phase: 'ai', current: done, total, message: L(`Consultando ${PROVIDERS[cfg.provider].label}...`, `Asking ${PROVIDERS[cfg.provider].label}...`) }), ctl.signal);
        const improved = applyAiHints(c, r.hints);
        aiInfo = { provider: PROVIDERS[cfg.provider].label, model: r.model, improved, error: r.error };
      } catch (e) {
        aiInfo = { provider: PROVIDERS[cfg.provider].label, model: cfg.model || PROVIDERS[cfg.provider].defaultModel, improved: 0, error: (e as Error).message };
      } finally {
        clearInterval(timer);
      }
    }
  }

  // Texto de los avisos de episodios que ya había, para reescribirlos solo si cambian
  for (const n of c.notes) c.noteText.set(n.file.abs, await fsp.readFile(n.file.abs, 'utf8').catch(() => ''));
  const plan = layout(c, opts.options);
  if (aiInfo) plan.ai = aiInfo;
  emit({ phase: 'done', current: 1, total: 1, message: L('Listo', 'Done') });
  return plan;
}
