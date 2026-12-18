import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setLang, type Lang, type ThemePref } from '../shared/i18n';
import App from './App';
import { applyTheme } from './theme';
import './styles.css';

// El proceso principal pasa el idioma y el tema guardados en la dirección de la página,
// así la primera imagen ya sale como el usuario la dejó (sin parpadeo de idioma ni de color)
const params = new URLSearchParams(location.search);
const lang: Lang = params.get('lang') === 'en' ? 'en' : 'es';
const theme = (['light', 'dark'].includes(params.get('theme') ?? '') ? params.get('theme') : 'system') as ThemePref;
setLang(lang);
applyTheme(theme);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialUi={{ language: lang, theme }} />
  </StrictMode>,
);
