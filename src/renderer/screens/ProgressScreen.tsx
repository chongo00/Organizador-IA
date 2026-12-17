import type { ProgressEvent } from '../../engine/types';

interface Props {
  mode: 'analyze' | 'execute' | 'undo';
  title: string;
  progress: ProgressEvent | null;
  onCancel?: () => void;
}

const PHASE_TEXT: Record<ProgressEvent['phase'], string> = {
  scan: 'Leyendo carpetas y archivos',
  plan: 'Reconociendo películas, series y episodios',
  ai: 'Revisando los nombres difíciles con IA',
  execute: 'Moviendo y renombrando archivos',
  cleanup: 'Quitando carpetas que quedaron vacías',
  undo: 'Devolviendo cada archivo a su sitio',
  done: 'Terminando',
};

export function ProgressScreen({ mode, title, progress, onCancel }: Props) {
  const p = progress;
  const determinate = !!p && p.total > 0 && p.phase !== 'scan';
  const pct = determinate ? Math.min(100, Math.round((p!.current / p!.total) * 100)) : 0;

  let count = '';
  if (p?.phase === 'scan') count = `${p.current.toLocaleString('es')} archivos encontrados`;
  else if (determinate && p?.phase === 'ai') count = `${p.current} de ${p.total} títulos`;
  else if (determinate) count = `${p!.current.toLocaleString('es')} de ${p!.total.toLocaleString('es')}`;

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
            {mode === 'execute' ? 'Detener' : 'Cancelar'}
          </button>
        )}
      </div>
    </div>
  );
}
