import { useEffect, useState } from 'react';
import type { HistoryEntry } from '../../engine/types';
import { api } from '../api';
import { L, type Lang } from '../../shared/i18n';
import { cleanError, folderName, pluralL, relTime } from '../format';
import { Tape } from '../icons';

interface Props {
  busy: boolean;
  /** Al cambiar de idioma se vuelve a pedir la lista para que los resúmenes salgan traducidos */
  lang: Lang;
  onToast: (msg: string) => void;
}

export function HistoryScreen({ busy, lang, onToast }: Props) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  const load = () => api.history().then(setItems);
  useEffect(() => {
    load();
  }, [lang]);

  const undo = async (h: HistoryEntry) => {
    setWorking(h.id);
    try {
      const r = await api.undo(h.id);
      onToast(
        r.failed
          ? L(`Se restauraron ${r.restored} archivos; ${r.failed} no se encontraron`, `${r.restored} files restored; ${r.failed} were not found`)
          : L('Deshecho: ', 'Undone: ') + pluralL(r.restored, ['archivo volvió a su sitio', 'archivos volvieron a su sitio'], ['file put back', 'files put back']),
      );
    } catch (e) {
      onToast(cleanError(e));
    }
    setWorking(null);
    load();
  };

  return (
    <div className="scroll">
      <h1 className="page-title">{L('Historial', 'History')}</h1>
      <p className="lede">
        {L(
          'Cada vez que organizas una carpeta queda anotado qué se movió y adónde. Si algo no te gusta, puedes deshacerlo aunque hayas cerrado el programa. Conviene deshacer primero lo más reciente.',
          'Every time you organize a folder, what moved and where is written down. If you do not like something, you can undo it even after closing the app. Undo the most recent first.',
        )}
      </p>
      {items && items.length === 0 && <p className="empty">{L('Todavía no has organizado ninguna carpeta.', 'You have not organized any folder yet.')}</p>}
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
                  {L('Abrir', 'Open')}
                </button>
                {h.undone ? (
                  <Tape color="blanca">{L('Deshecho', 'Undone')}</Tape>
                ) : (
                  <button className="btn" disabled={busy || working !== null || h.ops === 0} onClick={() => undo(h)}>
                    {working === h.id ? L('Deshaciendo…', 'Undoing…') : L('Deshacer', 'Undo')}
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
