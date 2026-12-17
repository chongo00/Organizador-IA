import type { OrganizerApi } from '../shared/api';
import { createMockApi } from './mock';

declare global {
  interface Window {
    api?: OrganizerApi;
  }
}

/** En la app de escritorio usa el puente de Electron; en el navegador, datos de ejemplo */
export const api: OrganizerApi = window.api ?? createMockApi();
