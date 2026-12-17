// Datos de los proveedores de IA (sin dependencias: se usa en la ventana y en el motor).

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
    keyPrefix: 'AIza',
    suggested: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite'],
  },
  nvidia: {
    label: 'NVIDIA',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    keyUrl: 'https://build.nvidia.com/settings/api-keys',
    keyPrefix: 'nvapi-',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    suggested: ['meta/llama-3.3-70b-instruct', 'nvidia/llama-3.1-nemotron-70b-instruct', 'qwen/qwen2.5-72b-instruct'],
  },
  claude: {
    label: 'Claude (Anthropic)',
    defaultModel: 'claude-opus-5-5',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keyPrefix: 'sk-ant-',
    suggested: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  openai: {
    label: 'IA local (Ollama, LM Studio)',
    defaultModel: 'llama3.1',
    baseUrl: 'http://localhost:11434/v1',
    suggested: ['llama3.1', 'qwen2.5', 'mistral'],
  },
};

export const PROVIDER_ORDER: AiProviderId[] = ['gemini', 'claude', 'nvidia', 'openai'];

/** Reconoce el proveedor por el formato de la clave */
export function detectProvider(key: string): AiProviderId | undefined {
  const k = key.trim();
  if (k.startsWith('AIza')) return 'gemini';
  if (k.startsWith('nvapi-')) return 'nvidia';
  if (k.startsWith('sk-ant-')) return 'claude';
  return undefined;
}

/** Direcciones que la app puede abrir en el navegador */
export const ALLOWED_LINKS = Object.values(PROVIDERS)
  .map((p) => p.keyUrl)
  .filter((u): u is string => !!u);
