import type { CategoryId } from '../../engine/types';
import { L } from '../../shared/i18n';
import { folderName } from '../format';
import { Tape } from '../icons';

// Ejemplos fijos e inventados, iguales en todos los equipos: la portada no lee ninguna carpeta del usuario.
// El resultado de cada uno es el que da el motor de verdad con ese nombre de archivo.
const EXAMPLES: Array<{ raw: string; clean: string; where: string; cat: CategoryId }> = [
  { raw: 'Nosferatu.1922.1080p.BluRay.x264-GRUPO.mkv', clean: 'Nosferatu (1922).mkv', where: 'Películas\\Nosferatu (1922)', cat: 'peliculas' },
  { raw: 'los viajeros\\temporada 2\\2x05 - El puerto.mp4', clean: 'Los Viajeros - S02E05 - El puerto.mp4', where: 'Series\\Los Viajeros\\Temporada 2', cat: 'series' },
  { raw: 'Descargas\\Factura luz julio 2026.pdf', clean: 'Factura luz julio 2026.pdf', where: 'Documentos', cat: 'documentos' },
  { raw: 'Descargas\\IMG_20260812_193012.jpg', clean: 'IMG_20260812_193012.jpg', where: 'Imágenes', cat: 'imagenes' },
];

interface Props {
  error?: string;
  recent: string[];
  onPick: () => void;
  onOpen: (p: string) => void;
}

export function DropScreen({ error, recent, onPick, onOpen }: Props) {
  return (
    <div className="home scroll">
      <section className="home-intro">
        {error && (
          <div className="banner" role="alert">
            <b>{L('No se pudo analizar la carpeta', 'The folder could not be analyzed')}</b>
            <span>{error}</span>
          </div>
        )}
        <h1>{L('Dame una carpeta y la dejo ordenada.', 'Give me a folder and I will tidy it up.')}</h1>
        <div className="home-actions">
          <button className="btn primary big" onClick={onPick} autoFocus>
            {L('Elegir carpeta', 'Choose folder')}
          </button>
          <span>{L('o arrástrala a esta ventana', 'or drag it onto this window')}</span>
        </div>
      </section>

      <section className="samples" aria-labelledby="samples-title">
        <h2 id="samples-title">{L('Así queda cada archivo', 'Where each file ends up')}</h2>
        <ol>
          {EXAMPLES.map((ex, i) => (
            <li key={ex.raw} style={{ '--i': i } as React.CSSProperties}>
              <span className="raw">{ex.raw}</span>
              <span className="clean">
                <Tape category={ex.cat} />
                <b>{ex.clean}</b>
              </span>
              <span className="where">
                {L('en', 'in')} {ex.where}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {recent.length > 0 && (
        <section className="recent" aria-labelledby="recent-title">
          <h2 id="recent-title">{L('Carpetas recientes', 'Recent folders')}</h2>
          <div className="recent-list">
            {recent.map((r) => (
              <button key={r} onClick={() => onOpen(r)} title={L(`Analizar ${r}`, `Analyze ${r}`)}>
                <b>{folderName(r)}</b>
                <span>{r}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
