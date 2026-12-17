import { useEffect, useState } from 'react';
import { folderName } from '../format';

// Ejemplos reales del tipo de nombres que arregla
const EXAMPLES = [
  { raw: 'Interstellar.2014.1080p.BluRay.x264-[@cinema_hd].mkv', clean: 'Interstellar (2014).mkv', where: 'en Películas/Interstellar (2014)' },
  { raw: 'HUNTER -X- HUNTER/Hunter x Hunter 03.mp4', clean: 'Hunter x Hunter - S01E03.mp4', where: 'en Anime/Hunter x Hunter' },
  { raw: 'temp 2/02x01- Llegó de la Nocheósfera - Hora de Aventura Online_2.mp4', clean: 'Adventure Time - S02E01 - Llegó de la Nocheósfera.mp4', where: 'en Series/Adventure Time/Temporada 2' },
  { raw: 'Ted 2 (2015) [WEB-DL 1080p] Latino.mp4', clean: 'Ted 2 (2015).mp4', where: 'en Películas/Ted (Colección)/Ted 2 (2015)' },
];

interface Props {
  error?: string;
  recent: string[];
  onPick: () => void;
  onOpen: (p: string) => void;
}

export function DropScreen({ error, recent, onPick, onOpen }: Props) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % EXAMPLES.length), 4200);
    return () => clearInterval(t);
  }, []);
  const ex = EXAMPLES[i];

  return (
    <div className="drop">
      <div className="drop-stage">
        {error && (
          <div className="banner" role="alert">
            <b>No se pudo analizar la carpeta</b>
            <span>{error}</span>
          </div>
        )}
        <h1>Dame una carpeta y la dejo ordenada.</h1>
        <p>
          Cada película en su carpeta con su nombre y año, cada serie con sus temporadas y episodios numerados, y todo lo demás
          agrupado por tipo. Funciona sin internet.
        </p>
        <div className="drop-actions">
          <button className="btn primary big" onClick={onPick} autoFocus>
            Elegir carpeta
          </button>
          <span>o arrástrala a esta ventana</span>
        </div>

        <div className="demo swap" key={i} aria-hidden="true">
          <div className="demo-raw">{ex.raw}</div>
          <div className="demo-clean">
            {ex.clean}
            <span className="where">{ex.where}</span>
          </div>
        </div>
      </div>

      {recent.length > 0 && (
        <div className="recent">
          <h2>Carpetas recientes</h2>
          <div className="recent-list">
            {recent.map((r) => (
              <button key={r} onClick={() => onOpen(r)} title={r}>
                <b>{folderName(r)}</b>
                <span>{r}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
