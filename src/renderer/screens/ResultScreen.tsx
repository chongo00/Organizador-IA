import type { ExecutionResult, Plan } from '../../engine/types';
import { L } from '../../shared/i18n';
import { pluralL, relPath } from '../format';
import { IconOpen, IconUndo } from '../icons';

interface Props {
  plan: Plan;
  result: ExecutionResult;
  onOpen: () => void;
  onUndo: () => void;
  onAgain: () => void;
  onNew: () => void;
}

const whyLabel = (s: 'fixed' | 'skipped' | 'failed' | 'ok') =>
  ({ fixed: L('Arreglado solo', 'Fixed automatically'), skipped: L('Sin mover', 'Not moved'), failed: L('Error', 'Error'), ok: '' })[s];

export function ResultScreen({ plan, result: r, onOpen, onUndo, onAgain, onNew }: Props) {
  const moved = r.done + r.fixed;
  const pending = r.skipped + r.failed;
  const title = r.cancelled
    ? L('Se detuvo a mitad de camino.', 'It stopped halfway.')
    : pending
      ? L('Casi todo quedó ordenado.', 'Almost everything is sorted.')
      : L('Listo, la carpeta está ordenada.', 'Done, the folder is tidy.');
  const secs = Math.max(1, Math.round(r.durationMs / 1000));
  const extra: string[] = [];
  if (r.fixed)
    extra.push(
      r.fixed === 1
        ? L('1 tenía algún problema y se arregló solo', '1 had a problem and was fixed automatically')
        : L(`${r.fixed} tenían algún problema y se arreglaron solos`, `${r.fixed} had a problem and were fixed automatically`),
    );
  if (r.notes)
    extra.push(
      r.notes === 1
        ? L('se dejó un aviso de episodios que faltan («Faltan episodios.txt»)', 'a missing-episodes note was left ("Faltan episodios.txt")')
        : L(`se dejaron ${r.notes} avisos de episodios que faltan («Faltan episodios.txt»)`, `${r.notes} missing-episodes notes were left ("Faltan episodios.txt")`),
    );
  if (r.removedDirs) extra.push(L('se quitaron ', '') + pluralL(r.removedDirs, ['carpeta vacía', 'carpetas vacías'], ['empty folder removed', 'empty folders removed']));
  const extraText = extra.length ? ` ${extra.join(L(' y ', ' and ')).replace(/^./, (c) => c.toUpperCase())}.` : '';

  let pendingText = '';
  if (pending === 1)
    pendingText = L(
      ' 1 archivo no se pudo mover; abajo está el motivo. Si está abierto en otro programa, ciérralo y pulsa «Volver a intentar».',
      ' 1 file could not be moved; the reason is below. If it is open in another program, close it and press "Try again".',
    );
  else if (pending > 1)
    pendingText = L(
      ` ${pending} archivos no se pudieron mover; abajo está el motivo. Si están abiertos en otro programa, ciérralo y pulsa «Volver a intentar».`,
      ` ${pending} files could not be moved; the reasons are below. If they are open in another program, close it and press "Try again".`,
    );

  const issues = [...r.issues].sort((a, b) => (a.status === 'fixed' ? 1 : 0) - (b.status === 'fixed' ? 1 : 0));

  return (
    <div className="scroll">
      <div className="result">
        <h1>{title}</h1>
        <p className="summary">
          <b>{pluralL(moved, ['archivo organizado', 'archivos organizados'], ['file organized', 'files organized'])}</b> {L('en', 'in')} {secs} s.
          {extraText}
          {pendingText}
          {r.cancelled && L(' Lo que ya se movió está guardado en el historial y se puede deshacer.', ' Whatever was already moved is saved in History and can be undone.')}
        </p>
        <div className="result-actions">
          <button className="btn primary big" onClick={onOpen}>
            <IconOpen />
            {L('Abrir carpeta', 'Open folder')}
          </button>
          {(pending > 0 || r.cancelled) && (
            <button className="btn big" onClick={onAgain}>
              {L('Volver a intentar', 'Try again')}
            </button>
          )}
          <button className="btn big" onClick={onUndo}>
            <IconUndo />
            {L('Deshacer todo', 'Undo everything')}
          </button>
          <button className="btn ghost big" onClick={onNew}>
            {L('Organizar otra carpeta', 'Organize another folder')}
          </button>
        </div>

        {issues.length > 0 && (
          <section className="issues">
            <h2>{L('Detalles', 'Details')}</h2>
            <ul>
              {issues.slice(0, 300).map((i) => (
                <li key={i.opId}>
                  <span className={`why ${i.status}`}>
                    {whyLabel(i.status)}: {i.message}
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
