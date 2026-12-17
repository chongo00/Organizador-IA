import { useMemo, useState } from 'react';
import { CATEGORY_ORDER } from '../../engine/constants';
import type { CategoryId, Plan, PlanUnit } from '../../engine/types';
import { CAT_COLOR, catLabel, describeContents, formatBytes, opBytes, plural, profileNote, relPath, splitDir } from '../format';
import { IconChevron } from '../icons';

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

function UnitRow({ unit, root, on, onToggle }: { unit: PlanUnit; root: string; on: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const files = unit.ops.length;
  const color = unit.kind === 'junk' || unit.kind === 'duplicate' ? '#8a929c' : CAT_COLOR[unit.category];
  const dest = unit.kind === 'junk' ? 'Papelera de reciclaje' : unit.destRel || 'Esta misma carpeta';

  return (
    <li className={`unit ${open ? 'open' : ''} ${on ? '' : 'off'}`} style={{ '--spine': color } as React.CSSProperties}>
      <div
        className="unit-row"
        onClick={() => setOpen(!open)}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onKeyDown={(e) => {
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
          aria-label={`Incluir ${unit.title}`}
          onClick={(e) => e.stopPropagation()}
          onChange={onToggle}
        />
        <div className="unit-main">
          <div className="unit-title">
            {unit.title}
            {unit.year ? <span className="year">{unit.year}</span> : null}
          </div>
          <div className="unit-sub">
            {unit.detail && <span>{unit.detail}</span>}
            <span className="dest">{dest}</span>
          </div>
        </div>
        <div className="unit-count">
          {plural(files, 'archivo', 'archivos')}
          {unit.unchanged > 0 && (
            <>
              <br />
              {unit.unchanged} ya en su sitio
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
                <span className="op-from">{relPath(root, o.from)}</span>
                {o.kind === 'trash' ? (
                  <span className="op-to trash">a la papelera de reciclaje</span>
                ) : (
                  <span className="op-to">
                    <span className="dir">{to.dir}</span>
                    {to.name}
                  </span>
                )}
              </li>
            );
          })}
          {unit.ops.length > OPS_SHOWN && <li className="more">y {unit.ops.length - OPS_SHOWN} archivos más con el mismo formato</li>}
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
              Volver a analizar
            </button>
            <button className="btn" onClick={onPick}>
              Cambiar carpeta
            </button>
          </div>
        </div>

        {nothing ? (
          <p className="plan-summary">Esta carpeta ya está ordenada: no hay nada que mover.</p>
        ) : (
          <p className="plan-summary">
            {contents ? <>Encontré {contents}. </> : null}
            Se moverán <b>{plural(plan.stats.ops, 'archivo', 'archivos')}</b> ({formatBytes(plan.stats.bytes)})
            {plan.stats.unchanged > 0 ? <>; {plural(plan.stats.unchanged, 'ya está', 'ya están')} en su sitio</> : null}.
          </p>
        )}
        <div className="plan-notes">
          <span>{profileNote(plan)}</span>
          {plan.ai && !plan.ai.error && (
            <span className="note-ai ok">
              {plan.ai.provider} revisó los títulos{plan.ai.improved ? ` y mejoró ${plural(plan.ai.improved, 'nombre', 'nombres')}` : ' y no hizo falta cambiar ninguno'}.
            </span>
          )}
          {plan.ai?.error && (
            <span className="note-ai err">
              {plan.ai.improved ? `${plan.ai.provider} mejoró ${plural(plan.ai.improved, 'nombre', 'nombres')}, pero parte de la consulta falló: ` : 'No se usó la IA: '}
              {plan.ai.error}. El resto se ordenó sin IA.
            </span>
          )}
          {!plan.ai && aiEnabled && <span>La IA está activada, pero no hubo títulos que revisar.</span>}
        </div>
        {plan.warnings.length > 0 && (
          <details className="warnings">
            <summary>{plural(plan.warnings.length, 'aviso', 'avisos')} del análisis</summary>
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
              Todo<span className="count">{actionable.length}</span>
            </button>
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                style={{ '--tab': CAT_COLOR[t.id] } as React.CSSProperties}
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
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {visible.map((u) => (
            <UnitRow key={u.id} unit={u} root={plan.root} on={!skip.has(u.id)} onToggle={() => toggle(u.id)} />
          ))}
        </ul>
      </div>

      <footer className="plan-foot">
        <span className="sel">
          {nothing ? (
            ''
          ) : (
            <>
              {selected.length === actionable.length ? 'Todo incluido' : `${selected.length} de ${actionable.length} grupos incluidos`}
              {', '}
              <button className="link" onClick={toggleVisible}>
                {allOn ? 'quitar los visibles' : 'incluir los visibles'}
              </button>
            </>
          )}
        </span>
        <div className="actions">
          {nothing ? (
            <button className="btn primary big" onClick={onClose}>
              Elegir otra carpeta
            </button>
          ) : (
            <button className="btn primary big" disabled={selOps.length === 0} onClick={onRun}>
              Organizar {plural(selOps.length, 'archivo', 'archivos')}
              <span style={{ opacity: 0.65, fontWeight: 500 }}>{formatBytes(opBytes(selOps))}</span>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
