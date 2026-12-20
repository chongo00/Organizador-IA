import { useMemo, useState } from 'react';
import { CATEGORY_ORDER } from '../../engine/constants';
import type { CategoryId, Plan, PlanUnit } from '../../engine/types';
import { L } from '../../shared/i18n';
import { CAT_TAPE, catLabel, describeContents, fileCount, formatBytes, opBytes, pluralL, profileNote, relPath, splitDir } from '../format';
import { IconChevron, Tape } from '../icons';

interface Props {
  plan: Plan;
  skip: Set<string>;
  onSkipChange: (s: Set<string>) => void;
  onRun: () => void;
  onPick: () => void;
  onReanalyze: () => void;
  onClose: () => void;
  aiEnabled: boolean;
}

const OPS_SHOWN = 250;

function UnitRow({ unit, root, on, showTape, onToggle }: { unit: PlanUnit; root: string; on: boolean; showTape: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const files = unit.ops.filter((o) => o.kind !== 'write').length;
  const notes = unit.ops.filter((o) => o.kind === 'write');
  const tape =
    unit.kind === 'junk' ? <Tape color="blanca">{L('Papelera', 'Recycle Bin')}</Tape> : unit.kind === 'duplicate' ? <Tape color="blanca">{L('Duplicado', 'Duplicate')}</Tape> : <Tape category={unit.category} />;
  const dest = unit.kind === 'junk' ? L('Papelera de reciclaje', 'Recycle Bin') : unit.destRel || L('Esta misma carpeta', 'This same folder');

  return (
    <li className={`unit ${open ? 'open' : ''} ${on ? '' : 'off'}`}>
      <div
        className="unit-row"
        onClick={() => setOpen(!open)}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onKeyDown={(e) => {
          // La casilla de dentro maneja su propia tecla Espacio
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(!open);
          }
        }}
      >
        <input
          type="checkbox"
          className="check"
          checked={on}
          aria-label={L(`Incluir ${unit.title}`, `Include ${unit.title}`)}
          onClick={(e) => e.stopPropagation()}
          onChange={onToggle}
        />
        <div className="unit-main">
          <div className="unit-title">
            {unit.title}
            {unit.year ? <span className="year">{unit.year}</span> : null}
          </div>
          <div className="unit-sub">
            {showTape && tape}
            {unit.detail && <span>{unit.detail}</span>}
            {unit.missing && <span className="missing">{unit.missing}</span>}
            <span className="dest">{dest}</span>
          </div>
        </div>
        <div className="unit-count">
          {files > 0 ? fileCount(files) : notes.length ? L('Solo el aviso', 'Note only') : fileCount(0)}
          {unit.unchanged > 0 && (
            <>
              <br />
              {L(`${unit.unchanged} ya en su sitio`, `${unit.unchanged} already in place`)}
            </>
          )}
        </div>
        <span className="chev">
          <IconChevron />
        </span>
      </div>
      {open && (
        <ul className="ops">
          {unit.ops.slice(0, OPS_SHOWN).map((o) => {
            const to = splitDir(relPath(root, o.to));
            return (
              <li key={o.id}>
                <span className="op-from">
                  {o.kind === 'write' ? (o.content !== undefined ? L('Aviso de episodios que faltan', 'Missing-episodes note') : L('Aviso viejo: ya no falta nada', 'Old note: nothing is missing now')) : relPath(root, o.from)}
                </span>
                {o.kind === 'write' && o.content === undefined ? (
                  <span className="op-to trash">{L('se borra', 'is deleted')} {relPath(root, o.to)}</span>
                ) : o.kind === 'trash' ? (
                  <span className="op-to trash">{L('a la papelera de reciclaje', 'to the Recycle Bin')}</span>
                ) : (
                  <span className="op-to">
                    <span className="dir">{to.dir}</span>
                    {to.name}
                  </span>
                )}
              </li>
            );
          })}
          {unit.ops.length > OPS_SHOWN && <li className="more">{L(`y ${unit.ops.length - OPS_SHOWN} archivos más con el mismo formato`, `and ${unit.ops.length - OPS_SHOWN} more files in the same format`)}</li>}
        </ul>
      )}
    </li>
  );
}

export function PlanScreen({ plan, skip, onSkipChange, onRun, onPick, onReanalyze, onClose, aiEnabled }: Props) {
  const [tab, setTab] = useState<CategoryId | 'all'>('all');
  const actionable = plan.units.filter((u) => u.ops.length > 0);

  const tabs = useMemo(() => {
    const counts = new Map<CategoryId, number>();
    for (const u of actionable) counts.set(u.category, (counts.get(u.category) ?? 0) + 1);
    return CATEGORY_ORDER.filter((c) => counts.has(c)).map((c) => ({ id: c, n: counts.get(c)! }));
  }, [plan]);

  const visible = tab === 'all' ? actionable : actionable.filter((u) => u.category === tab);
  const selected = actionable.filter((u) => !skip.has(u.id));
  const selOps = selected.flatMap((u) => u.ops);
  const selMoves = selOps.filter((o) => o.kind !== 'write');
  const allOn = visible.every((u) => !skip.has(u.id));

  const toggle = (id: string) => {
    const s = new Set(skip);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    onSkipChange(s);
  };
  const toggleVisible = () => {
    const s = new Set(skip);
    for (const u of visible) {
      if (allOn) s.add(u.id);
      else s.delete(u.id);
    }
    onSkipChange(s);
  };

  const contents = describeContents(plan.units);
  const nothing = actionable.length === 0;

  return (
    <div className="plan">
      <header className="plan-head">
        <div className="plan-head-top">
          <div>
            <h1>{plan.rootName}</h1>
            <div className="plan-path">{plan.root}</div>
          </div>
          <div className="inline">
            <button className="btn ghost" onClick={onReanalyze}>
              {L('Volver a analizar', 'Analyze again')}
            </button>
            <button className="btn" onClick={onPick}>
              {L('Cambiar carpeta', 'Change folder')}
            </button>
          </div>
        </div>

        {nothing ? (
          <p className="plan-summary">{L('Esta carpeta ya está ordenada: no hay nada que mover.', 'This folder is already tidy: there is nothing to move.')}</p>
        ) : (
          <p className="plan-summary">
            {contents ? <>{L('Encontré', 'Found')} {contents}. </> : null}
            {plan.stats.ops > 0 ? (
              <>
                {L('Se moverán', 'Moving')} <b>{fileCount(plan.stats.ops)}</b> ({formatBytes(plan.stats.bytes)})
              </>
            ) : (
              L('No hay archivos que mover', 'There are no files to move')
            )}
            {plan.stats.unchanged > 0 ? <>; {pluralL(plan.stats.unchanged, ['ya está', 'ya están'], ['is', 'are'])} {L('en su sitio', 'already in place')}</> : null}.
            {plan.stats.notes > 0 ? (
              <>
                {' '}
                {L(
                  'También se dejará o actualizará el aviso «Faltan episodios.txt» en las series incompletas.',
                  'It will also leave or update the "Faltan episodios.txt" note in incomplete series.',
                )}
              </>
            ) : null}
          </p>
        )}
        <div className="plan-notes">
          <span>{profileNote(plan)}</span>
          {plan.ai && !plan.ai.error && (
            <span className="note-ai ok">
              {plan.ai.improved
                ? L(`${plan.ai.provider} revisó los títulos y mejoró `, `${plan.ai.provider} checked the titles and improved `) +
                  pluralL(plan.ai.improved, ['nombre', 'nombres'], ['name', 'names'])
                : L(`${plan.ai.provider} revisó los títulos y no hizo falta cambiar ninguno`, `${plan.ai.provider} checked the titles and none needed changes`)}
              .
            </span>
          )}
          {plan.ai?.error && (
            <span className="note-ai err">
              {plan.ai.improved
                ? L(`${plan.ai.provider} mejoró ${plan.ai.improved} nombres, pero parte de la consulta falló: `, `${plan.ai.provider} improved ${plan.ai.improved} names, but part of the request failed: `)
                : L('No se usó la IA: ', 'AI was not used: ')}
              {plan.ai.error}. {L('El resto se ordenó sin IA.', 'The rest was sorted without AI.')}
            </span>
          )}
          {!plan.ai && aiEnabled && <span>{L('La IA está activada, pero no hubo títulos que revisar.', 'AI is on, but there were no titles to check.')}</span>}
        </div>
        {plan.warnings.length > 0 && (
          <details className="warnings">
            <summary>{pluralL(plan.warnings.length, ['aviso del análisis', 'avisos del análisis'], ['analysis warning', 'analysis warnings'])}</summary>
            <ul>
              {plan.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </details>
        )}

        {!nothing && (
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>
              {L('Todo', 'All')}<span className="count">{actionable.length}</span>
            </button>
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                data-c={CAT_TAPE[t.id]}
                onClick={() => setTab(t.id)}
              >
                {catLabel(t.id)}
                <span className="count">{t.n}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="shelf">
        <ul>
          {visible.map((u) => (
            <UnitRow key={u.id} unit={u} root={plan.root} on={!skip.has(u.id)} showTape={tab === 'all'} onToggle={() => toggle(u.id)} />
          ))}
        </ul>
      </div>

      <footer className="plan-foot">
        <span className="sel">
          {nothing ? (
            ''
          ) : (
            <>
              {selected.length === actionable.length
                ? L('Todo incluido', 'Everything included')
                : L(`${selected.length} de ${actionable.length} grupos incluidos`, `${selected.length} of ${actionable.length} groups included`)}
              {', '}
              <button className="link" onClick={toggleVisible}>
                {allOn ? L('quitar los visibles', 'exclude the visible ones') : L('incluir los visibles', 'include the visible ones')}
              </button>
            </>
          )}
        </span>
        <div className="actions">
          {nothing ? (
            <button className="btn primary big" onClick={onClose}>
              {L('Elegir otra carpeta', 'Choose another folder')}
            </button>
          ) : (
            <button className="btn primary big" disabled={selOps.length === 0} onClick={onRun}>
              {selMoves.length ? (
                <>
                  {L('Organizar', 'Organize')} {fileCount(selMoves.length)}
                  <span className="size">{formatBytes(opBytes(selMoves))}</span>
                </>
              ) : (
                L('Guardar los avisos', 'Save the notes')
              )}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
