// Contrato entre la ventana (React) y el proceso principal (Electron).

import type { ExecutionResult, HistoryEntry, OrganizeOptions, Plan, ProgressEvent } from '../engine/types';
import type { Lang, ThemePref } from './i18n';
import type { AiProviderId } from './providers';

export interface Settings {
  options: OrganizeOptions;
  /** Organizar en cuanto termina el análisis, sin mostrar el plan */
  autoOrganize: boolean;
  ai: {
    enabled: boolean;
    provider: AiProviderId;
    models: Partial<Record<AiProviderId, string>>;
    /** Dirección del servidor local compatible con OpenAI */
    baseUrl?: string;
  };
  recent: string[];
  ui: {
    /** Tema de la ventana: el de Windows, claro u oscuro */
    theme: ThemePref;
    /** Idioma de la interfaz; si falta, el del sistema */
    language?: Lang;
  };
}

export interface PublicSettings extends Settings {
  /** Claves guardadas, solo como "AIza…x9Q2" */
  keys: Partial<Record<AiProviderId, string>>;
  /** Windows cifra las claves con tu usuario */
  encrypted: boolean;
}

export interface UndoResult {
  restored: number;
  failed: number;
  messages: string[];
}

export interface AiTestResult {
  ok: boolean;
  message: string;
  models: string[];
  /** El modelo que funcionó, si no es el que estaba elegido (ya queda guardado) */
  model?: string;
}

export interface OrganizerApi {
  mock?: boolean;
  pickFolder(): Promise<string | null>;
  pathForFile(file: File): string;
  analyze(root: string): Promise<Plan>;
  execute(planId: string, skipUnits: string[]): Promise<ExecutionResult>;
  cancel(): Promise<void>;
  history(): Promise<HistoryEntry[]>;
  undo(id: string): Promise<UndoResult>;
  getSettings(): Promise<PublicSettings>;
  saveSettings(patch: Partial<Settings>): Promise<PublicSettings>;
  setKey(provider: AiProviderId, key: string): Promise<PublicSettings>;
  removeKey(provider: AiProviderId): Promise<PublicSettings>;
  testAi(provider: AiProviderId, model?: string, baseUrl?: string): Promise<AiTestResult>;
  openPath(p: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  onProgress(cb: (e: ProgressEvent) => void): () => void;
  onOpenFolder(cb: (p: string) => void): () => void;
}

export const IPC = {
  pickFolder: 'pick-folder',
  analyze: 'analyze',
  execute: 'execute',
  cancel: 'cancel',
  history: 'history',
  undo: 'undo',
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  setKey: 'ai:set-key',
  removeKey: 'ai:remove-key',
  testAi: 'ai:test',
  openPath: 'open-path',
  openExternal: 'open-external',
  progress: 'progress',
  openFolder: 'open-folder',
} as const;
