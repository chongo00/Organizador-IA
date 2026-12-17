import { useEffect, useState } from 'react';
import type { HistoryEntry } from '../../engine/types';
import { api } from '../api';
import { cleanError, folderName, plural, relTime } from '../format';

interface Props {
  busy: boolean;
  onToast: (msg: string) => void;
}

export function HistoryScreen({ busy, onToast }: Props) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  const load = () => api.history().then(setItems);
  useEffect(() => {
    load();
  }, []);

  const undo = async (h: HistoryEntry) => {
    setWorking(h.id);
    try {
      const r = await api.undo(h.id);
      onToast(r.failed ? `Se restauraron ${r.restored} archivos; ${r.failed} no se encontraron` : `Deshecho: ${plural(r.restored, 'archivo volvió', 'archivos volvieron')} a su sitio`);
    } catch (e) {
      onToast(cleanError(e));
    }
    setWorking(null);
    load();
  };

  return (
    <div className="scroll">
      <h1 className="page-title">Historial</h1>
      <p className="lede">
        Cada vez que organizas una carpeta queda anotado qué se movió y adónde. Si algo no te gusta, puedes deshacerlo aunque hayas
        cerrado el programa. Conviene deshacer primero lo más reciente.
      </p>
      {items && items.length === 0 && <p className="empty">Todavía no has organizado ninguna carpeta.</p>}
      {items && items.length > 0 && (
        <ul className="history">
          {items.map((h) => (
            <li key={h.id}>
              <div>
                <div className="what">{folderName(h.root)}</div>
                <div className="when">
                  {relTime(h.createdAt)}. {h.summary}
                </div>
                <div className="path">{h.root}</div>
              </div>
              <div className="row-actions">
                <button className="btn ghost" onClick={() => api.openPath(h.root).catch((e) => onToast(cleanError(e)))}>
                  Abrir
                </button>
                {h.undone ? (
                  <span className="tag">Deshecho</span>
                ) : (
                  <button className="btn" disabled={busy || working !== null || h.ops === 0} onClick={() => undo(h)}>
                    {working === h.id ? 'Deshaciendo…' : 'Deshacer'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
