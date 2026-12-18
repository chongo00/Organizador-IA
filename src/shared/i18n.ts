// Idioma de la interfaz. Cada texto se escribe en los dos idiomas donde se usa: L('Listo', 'Done').
// El proceso principal y la ventana guardan cada uno su idioma actual con setLang.

export type Lang = 'es' | 'en';
export type ThemePref = 'system' | 'light' | 'dark';

let current: Lang = 'es';

export function setLang(lang: Lang) {
  current = lang;
}

export function getLang(): Lang {
  return current;
}

/** Texto en el idioma actual */
export function L(es: string, en: string): string {
  return current === 'en' ? en : es;
}

/** Idioma por defecto según el del sistema: español si el sistema está en español, si no inglés */
export function langFromLocale(locale: string | undefined): Lang {
  return (locale ?? '').toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** Formato de números y fechas del idioma actual */
export function locale(): string {
  return current === 'en' ? 'en-US' : 'es';
}
