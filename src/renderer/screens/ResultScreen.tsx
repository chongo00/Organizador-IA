import type { ExecutionResult, Plan } from '../../engine/types';
import { plural, relPath } from '../format';
import { IconOpen, IconUndo } from '../icons';

interface Props {
  plan: Plan;
  result: ExecutionResult;
  onOpen: () => void;
  onUndo: () => void;
  onAgain: () => void;
  onNew: () => void;
}

const WHY_LABEL = { fixed: 'Arreglado solo', skipped: 'Sin mover', failed: 'Error', ok: '' } as const;

export function ResultScreen({ plan, result: r, onOpen, onUndo, onAgain, onNew }: Props) {
  const moved = r.done + r.fixed;
  const pending = r.skipped + r.failed;
  const title = r.cancelled ? 'Se detuvo a mitad de camino.' : pending ? 'Casi todo quedó ordenado.' : 'Listo, la carpeta está ordenada.';
  const secs = Math.max(1, Math.round(r.durationMs / 1000));
  const extra: string[] = [];
  if (r.fixed) extra.push(`${r.fixed === 1 ? '1 tenía algún problema y se arregló solo' : `${r.fixed} tenían algún problema y se arreglaron solos`}`);
  if (r.removedDirs) extra.push(`se quitaron ${plural(r.removedDirs, 'carpeta vacía', 'carpetas vacías')}`);
  const extraText = extra.length ? ` ${extra.join(' y ').replace(/^./, (c) => c.toUpperCase())}.` : '';

  const issues = [...r.issues].sort((a, b) => (a.status === 'fixed' ? 1 : 0) - (b.status === 'fixed' ? 1 : 0));

  return (
    <div className="scroll">
      <div className="result">
        <h1>{title}</h1>
        <p className="summary">
          <b>{plural(moved, 'archivo organizado', 'archivos organizados')}</b> en {secs} s.{extraText}
          {pending > 0 &&
            (pending === 1
              ? ' 1 archivo no se pudo mover; abajo está el motivo. Si está abierto en otro programa, ciérralo y pulsa «Volver a intentar».'
              : ` ${pending} archivos no se pudieron mover; abajo está el motivo. Si están abiertos en otro programa, ciérralo y pulsa «Volver a intentar».`)}
          {r.cancelled && ' Lo que ya se movió está guardado en el historial y se puede deshacer.'}
        </p>
        <div className="result-actions">
          <button className="btn primary big" onClick={onOpen}>
            <IconOpen />
            Abrir carpeta
          </button>
          {(pending > 0 || r.cancelled) && (
            <button className="btn big" onClick={onAgain}>
              Volver a intentar
            </button>
          )}
          <button className="btn big" onClick={onUndo}>
            <IconUndo />
            Deshacer todo
          </button>
          <button className="btn ghost big" onClick={onNew}>
            Organizar otra carpeta
          </button>
        </div>

        {issues.length > 0 && (
          <section className="issues">
            <h2>Detalles</h2>
            <ul>
              {issues.slice(0, 300).map((i) => (
                <li key={i.opId}>
                  <span className={`why ${i.status}`}>
                    {WHY_LABEL[i.status]}: {i.message}
                  </span>
                  <span className="file">{relPath(plan.root, i.from)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
