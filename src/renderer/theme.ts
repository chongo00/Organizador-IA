import type { ThemePref } from '../shared/i18n';

const darkQuery = () => matchMedia('(prefers-color-scheme: dark)');

/** Tema que se ve de verdad: el elegido, o el de Windows si se eligió "Como Windows" */
export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  return pref === 'system' ? (darkQuery().matches ? 'dark' : 'light') : pref;
}

export function applyTheme(pref: ThemePref): 'light' | 'dark' {
  const t = resolveTheme(pref);
  document.documentElement.dataset.theme = t;
  return t;
}

/** Aplica el tema y sigue los cambios de Windows mientras la preferencia sea "Como Windows" */
export function watchSystemTheme(pref: ThemePref, onApply: (t: 'light' | 'dark') => void): () => void {
  onApply(applyTheme(pref));
  const mq = darkQuery();
  const onChange = () => onApply(applyTheme(pref));
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
