import type { OrganizerApi } from '../shared/api';
import { createMockApi } from './mock';

declare global {
  interface Window {
    api?: OrganizerApi;
  }
}

/** Solo en desarrollo (npm run dev) la ventana del navegador usa datos inventados; la app instalada no los lleva */
function browserPreview(): OrganizerApi {
  if (import.meta.env.DEV) return createMockApi();
  throw new Error('Sortify tiene que abrirse como app de escritorio');
}

/** En la app de escritorio usa el puente de Electron */
export const api: OrganizerApi = window.api ?? browserPreview();
