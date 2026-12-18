// Datos de los proveedores de IA (sin dependencias externas: se usa en la ventana y en el motor).

import { L } from './i18n';

export type AiProviderId = 'gemini' | 'nvidia' | 'claude' | 'openai';

export interface ProviderInfo {
  label: string;
  defaultModel: string;
  keyUrl?: string;
  keyPrefix?: string;
  baseUrl?: string;
  /** Sugerencias para la lista de modelos antes de probar la conexión */
  suggested: string[];
}

export const PROVIDERS: Record<AiProviderId, ProviderInfo> = {
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPrefix: 'AQ.',
    suggested: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite'],
  },
  nvidia: {
    label: 'NVIDIA',
    defaultModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    keyUrl: 'https://build.nvidia.com/settings/api-keys',
    keyPrefix: 'nvapi-',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    // Catálogo de diciembre de 2026. Si NVIDIA retira alguno, el motor elige otro disponible.
    suggested: [
      'nvidia/nemotron-3.5-lightning-30b-a3b',
      'qwen/qwen4-35b-a3b',
      'z-ai/glm-5.3-flash',
      'minimaxai/minimax-m3.1-flash',
      'moonshotai/kimi-k3.1-pro',
      'google/gemma-3-12b-it',
    ],
  },
  claude: {
    label: 'Claude (Anthropic)',
    defaultModel: 'claude-opus-5-5',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keyPrefix: 'sk-ant-',
    suggested: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  openai: {
    // Se lee al usarlo para que salga en el idioma actual
    get label() {
      return L('IA local (Ollama, LM Studio)', 'Local AI (Ollama, LM Studio)');
    },
    defaultModel: 'llama3.1',
    baseUrl: 'http://localhost:11434/v1',
    suggested: ['llama3.1', 'qwen2.5', 'mistral'],
  },
};

export const PROVIDER_ORDER: AiProviderId[] = ['gemini', 'claude', 'nvidia', 'openai'];

/** Reconoce el proveedor por el formato de la clave */
export function detectProvider(key: string): AiProviderId | undefined {
  const k = key.trim();
  // Google AI Studio da claves "AQ." desde mayo de 2026; las antiguas empiezan por "AIza"
  if (k.startsWith('AIza') || k.startsWith('AQ.')) return 'gemini';
  if (k.startsWith('nvapi-')) return 'nvidia';
  if (k.startsWith('sk-ant-')) return 'claude';
  return undefined;
}

/** Direcciones que la app puede abrir en el navegador */
export const ALLOWED_LINKS = Object.values(PROVIDERS)
  .map((p) => p.keyUrl)
  .filter((u): u is string => !!u);
