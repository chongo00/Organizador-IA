import logoUrl from '../../build-resources/icon.svg';
import type { CategoryId } from '../engine/types';
import { CAT_TAPE, catLabel, type TapeColor } from './format';

const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, viewBox: '0 0 24 24', 'aria-hidden': true };

/** El mismo dibujo que el icono de la app: tres tiras que pasan de torcidas a rectas */
export function Logo({ size = 30 }: { size?: number }) {
  return <img src={logoUrl} width={size} height={size} alt="" draggable={false} />;
}

/** Cinta de etiquetadora con el nombre de la categoría */
export function Tape({ category, color, children }: { category?: CategoryId; color?: TapeColor; children?: React.ReactNode }) {
  const c = color ?? (category ? CAT_TAPE[category] : 'negra');
  return (
    <span className="tape" data-c={c}>
      {children ?? (category ? catLabel(category) : '')}
    </span>
  );
}

export const IconChevron = () => (
  <svg {...base} width="16" height="16">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export const IconOpen = () => (
  <svg {...base}>
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7V11" />
    <path d="M3 8v9.5A2.5 2.5 0 0 0 5.5 20h12.2a2 2 0 0 0 1.9-1.4l1.6-5A1.5 1.5 0 0 0 19.8 11.5H8.3a2 2 0 0 0-1.9 1.4L4 20" />
  </svg>
);

// Luna y sol del botón de tema: muestran el modo al que se cambia
export const IconMoon = () => (
  <svg {...base} width="18" height="18">
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
  </svg>
);

export const IconSun = () => (
  <svg {...base} width="18" height="18">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
  </svg>
);

export const IconUndo = () => (
  <svg {...base}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);
