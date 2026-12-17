const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, viewBox: '0 0 24 24', 'aria-hidden': true };

/** Logotipo: lomos ordenados de menor a mayor */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Organizador IA">
      <rect width="64" height="64" rx="15" fill="#f0b03f" />
      <rect x="14" y="15" width="7" height="34" rx="2.5" fill="#2a1d04" />
      <rect x="25" y="21" width="7" height="28" rx="2.5" fill="#2a1d04" opacity="0.85" />
      <rect x="36" y="27" width="7" height="22" rx="2.5" fill="#2a1d04" opacity="0.7" />
      <rect x="47" y="33" width="5" height="16" rx="2" fill="#2a1d04" opacity="0.55" />
    </svg>
  );
}

export const IconFolder = () => (
  <svg {...base}>
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
    <path d="M8 13.5h8M8 16.5h5" />
  </svg>
);

export const IconHistory = () => (
  <svg {...base}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
    <path d="M3.5 4.5v4h4" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const IconSettings = () => (
  <svg {...base}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2.2" />
    <circle cx="10" cy="17" r="2.2" />
  </svg>
);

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

export const IconUndo = () => (
  <svg {...base}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);
