import { useEffect, useRef } from 'react';
import { CATEGORY_ORDER } from '../engine/constants';
import type { CategoryId } from '../engine/types';
import { L } from '../shared/i18n';
import { Tape } from './icons';

// Qué guarda cada categoría del motor. Al ser un Record, una categoría nueva sin texto aquí no compila.
const WHAT_GOES: Record<CategoryId, [string, string]> = {
  peliculas: ['Cada película en su carpeta con nombre y año, con sus subtítulos. Las sagas van juntas.', 'Each movie in its own folder with title and year, with its subtitles. Sagas stay together.'],
  series: ['Una carpeta por serie y por temporada, con los episodios numerados (S01E01).', 'One folder per series and season, with numbered episodes (S01E01).'],
  anime: ['Igual que las series.', 'Same as series.'],
  documentales: ['Documentales sueltos o por temporadas.', 'Single documentaries or by season.'],
  shows: ['Conciertos, stand up y especiales.', 'Concerts, stand-up and specials.'],
  videos: ['Videos personales, clips y grabaciones que no son películas ni series.', 'Personal videos, clips and recordings that are not movies or series.'],
  musica: ['Canciones y audios: mp3, flac, wav, m4a...', 'Songs and audio: mp3, flac, wav, m4a...'],
  imagenes: ['Fotos, capturas y dibujos: jpg, png, heic, raw, psd...', 'Photos, screenshots and drawings: jpg, png, heic, raw, psd...'],
  documentos: ['pdf, Word, Excel, PowerPoint, txt, csv...', 'pdf, Word, Excel, PowerPoint, txt, csv...'],
  libros: ['Libros electrónicos: epub, mobi, azw3...', 'E-books: epub, mobi, azw3...'],
  comics: ['Cómics y manga: cbr, cbz...', 'Comics and manga: cbr, cbz...'],
  subtitulos: ['Subtítulos que no acompañan a ningún video. Los que sí, van con su video.', 'Subtitles with no video. Those that match a video go with it.'],
  comprimidos: ['zip, rar, 7z, iso...', 'zip, rar, 7z, iso...'],
  programas: ['Instaladores y apps: exe, msi, apk... Las carpetas de un programa se mueven enteras.', 'Installers and apps: exe, msi, apk... A program folder moves as a whole.'],
  proyectos: ['Carpetas de código (con .git, package.json...). Se mueven enteras, sin tocar nada dentro.', 'Code folders (with .git, package.json...). They move as a whole, untouched inside.'],
  otros: ['Lo que no encaja en ninguna de las anteriores.', 'Anything that fits none of the above.'],
};

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Ayuda breve: qué hace la app, los pasos reales y qué significa cada color de cinta */
export function HelpDialog({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="help"
      aria-labelledby="help-title"
      onClose={onClose}
      // Un clic fuera de la hoja (en el fondo oscurecido) también la cierra
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <h2 id="help-title">{L('Cómo funciona', 'How it works')}</h2>
      <p>
        {L(
          'Ordena cualquier carpeta: cada archivo va a la carpeta de su tipo (documentos, imágenes, música, libros, programas, comprimidos...). Las películas y series reciben un trato especial: cada película en su carpeta con su nombre y año, cada serie con sus temporadas y episodios numerados. Funciona sin internet y todo lo que hace se puede deshacer.',
          'It tidies any folder: every file goes to the folder for its type (documents, images, music, books, programs, archives...). Movies and series get special treatment: every movie in its own folder with its title and year, every series with numbered seasons and episodes. It works offline and everything it does can be undone.',
        )}
      </p>
      <ol>
        <li>{L('Elige una carpeta o arrástrala a la ventana. El análisis no mueve nada.', 'Choose a folder or drag it onto the window. The analysis moves nothing.')}</li>
        <li>{L('Revisa el plan y quita los grupos que no quieras tocar.', 'Check the plan and untick any groups you want left alone.')}</li>
        <li>
          {L(
            'Pulsa Organizar. Si algo no te gusta, Historial lo deshace aunque hayas cerrado el programa.',
            'Press Organize. If you do not like something, History undoes it even after you close the app.',
          )}
        </li>
      </ol>
      <h3>{L('Dónde va cada cosa', 'Where everything goes')}</h3>
      <dl className="help-cats">
        {CATEGORY_ORDER.map((c) => (
          <div key={c}>
            <dt>
              <Tape category={c} />
            </dt>
            <dd>{L(...WHAT_GOES[c])}</dd>
          </div>
        ))}
        <div>
          <dt>
            <Tape color="blanca">{L('Duplicado', 'Duplicate')}</Tape>
          </dt>
          <dd>{L('Copias idénticas de otro archivo. Van a la carpeta Duplicados para que decidas si borrarlas.', 'Identical copies of another file. They go to the Duplicados folder so you can decide whether to delete them.')}</dd>
        </div>
        <div>
          <dt>
            <Tape color="blanca">{L('Papelera', 'Recycle Bin')}</Tape>
          </dt>
          <dd>{L('Basura del sistema (Thumbs.db, desktop.ini...). Va a la papelera de reciclaje, de donde se puede recuperar.', 'System junk (Thumbs.db, desktop.ini...). It goes to the Recycle Bin, where it can be restored.')}</dd>
        </div>
      </dl>
      <h3>{L('Carpetas que ya ordenaste', 'Folders you already sorted')}</h3>
      <p>
        {L(
          'Puedes volver a ordenar la misma carpeta cuando llegue algo nuevo. Lo que ya estaba en su sitio no se renombra ni se mueve; los archivos nuevos entran en la carpeta que ya tenía su serie o película, aunque los pegues sueltos o dentro de otra subcarpeta. Si una serie está incompleta, Sortify deja en su carpeta «Faltan episodios.txt» con los episodios y temporadas que faltan, y lo borra cuando ya no falta nada. Puedes apagarlo en Ajustes.',
          'You can sort the same folder again whenever something new arrives. Whatever was already in place is not renamed or moved; new files go into the folder their series or movie already had, even if you paste them loose or inside another subfolder. When a series is incomplete, Sortify leaves "Faltan episodios.txt" in its folder listing the missing episodes and seasons, and removes it once nothing is missing. You can turn this off in Settings.',
        )}
      </p>
      <p className="help-note">
        {L(
          'El color marca el tipo: películas en rojo, series en azul, anime en verde, documentales y shows en amarillo, el resto de archivos en negro y lo que conviene revisar en blanco. Las carpetas se crean con estos nombres en español aunque uses la app en inglés.',
          'The color shows the type: movies in red, series in blue, anime in green, documentaries and shows in yellow, other files in black, and what is worth a look in white. Folders are created with their Spanish names even when you use the app in English.',
        )}
      </p>
      <p className="help-note">
        {L(
          'La IA es opcional. En Ajustes puedes poner una clave para afinar títulos difíciles; solo se envían los nombres de los archivos.',
          'AI is optional. In Settings you can add a key to refine tricky titles; only file names are sent.',
        )}
      </p>
      <div className="help-foot">
        <button className="btn primary" onClick={onClose} autoFocus>
          {L('Entendido', 'Got it')}
        </button>
      </div>
    </dialog>
  );
}
