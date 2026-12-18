import type { ProgressEvent } from '../../engine/types';
import { L, locale } from '../../shared/i18n';

interface Props {
  mode: 'analyze' | 'execute' | 'undo';
  title: string;
  progress: ProgressEvent | null;
  onCancel?: () => void;
}

const phaseText = (): Record<ProgressEvent['phase'], string> => ({
  scan: L('Leyendo carpetas y archivos', 'Reading folders and files'),
  plan: L('Reconociendo qué es cada archivo', 'Working out what each file is'),
  ai: L('Revisando los nombres difíciles con IA', 'Checking tricky names with AI'),
  execute: L('Moviendo y renombrando archivos', 'Moving and renaming files'),
  cleanup: L('Quitando carpetas que quedaron vacías', 'Removing folders left empty'),
  undo: L('Devolviendo cada archivo a su sitio', 'Putting each file back'),
  done: L('Terminando', 'Finishing'),
});

export function ProgressScreen({ mode, title, progress, onCancel }: Props) {
  const p = progress;
  const PHASE_TEXT = phaseText();
  const determinate = !!p && p.total > 0 && p.phase !== 'scan';
  const pct = determinate ? Math.min(100, Math.round((p!.current / p!.total) * 100)) : 0;

  let count = '';
  if (p?.phase === 'scan') count = L(`${p.current.toLocaleString(locale())} archivos encontrados`, `${p.current.toLocaleString(locale())} files found`);
  else if (determinate && p?.phase === 'ai') count = L(`${p.current} de ${p.total} títulos`, `${p.current} of ${p.total} titles`);
  else if (determinate) count = `${p!.current.toLocaleString(locale())} ${L('de', 'of')} ${p!.total.toLocaleString(locale())}`;

  return (
    <div className="progress-page">
      <div className="progress-box" aria-live="polite">
        <h1>{title}</h1>
        <p className="phase">{p ? (p.phase === 'ai' ? p.message : PHASE_TEXT[p.phase]) : mode === 'execute' ? PHASE_TEXT.execute : PHASE_TEXT.scan}</p>
        <div
          className={`bar ${determinate ? '' : 'indeterminate'}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={determinate ? pct : undefined}
        >
          <div style={determinate ? { width: `${pct}%` } : undefined} />
        </div>
        <div className="progress-meta">
          <span className="mono">{p && p.phase !== 'ai' && p.phase !== 'done' ? p.message : ''}</span>
          <span>{count}</span>
        </div>
        {onCancel && (
          <button className="btn" onClick={onCancel}>
            {mode === 'execute' ? L('Detener', 'Stop') : L('Cancelar', 'Cancel')}
          </button>
        )}
      </div>
    </div>
  );
}
