// IA opcional: mejora títulos, años, sagas y tipo (serie/anime/documental) a partir de los NOMBRES de archivo.
// Nunca se envía el contenido de los archivos. Si la IA falla, el plan sin IA sigue siendo válido.

import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { PROVIDERS, type AiProviderId } from '../shared/providers';
import type { AiHint } from './planner';

export { detectProvider, PROVIDERS, type AiProviderId } from '../shared/providers';

export interface AiConfig {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  /** Solo para proveedores compatibles con OpenAI (Ollama, LM Studio...) */
  baseUrl?: string;
}

export interface AiCandidate {
  id: string;
  kind: string;
  guess: string;
  year?: number;
  files: string[];
  folder?: string;
}

const SYSTEM = `Eres un experto en catalogar películas, series y anime a partir de nombres de archivo desordenados (descargas de Telegram, torrents, grabaciones).
Para cada elemento recibes: id, el tipo que se cree que es, el título que se dedujo sin IA, el año (si se dedujo), la carpeta donde estaba y algunos nombres de archivo.
Devuelve para cada id:
- title: el título real y limpio de la obra, como se conoce normalmente en el idioma que usan los nombres de archivo (no traduzcas si los archivos están en inglés; si están en español usa el título en español). Sin etiquetas técnicas, sin números de episodio, sin año, sin nombres de canales o grupos.
- year: año de estreno si es una película y estás seguro; 0 si no lo sabes o es una serie.
- type: "movie", "series", "anime", "documentary", "show" (stand-up, conciertos, especiales de TV) o "video" (video personal, clip, grabación de pantalla; no es una obra).
- collection: nombre de la saga si la película pertenece a una franquicia con varias películas (ej. "Toy Story", "Harry Potter"); "" si no.
Si no reconoces la obra, devuelve el título deducido tal cual y el mismo tipo. No inventes.`;

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          year: { type: 'integer' },
          type: { type: 'string', enum: ['movie', 'series', 'anime', 'documentary', 'show', 'video'] },
          collection: { type: 'string' },
        },
        required: ['id', 'title', 'year', 'type', 'collection'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

export class AiError extends Error {
  constructor(
    message: string,
    public fatal = false,
  ) {
    super(message);
  }
}

function withTimeout(ms: number, signal?: AbortSignal): AbortSignal {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  signal?.addEventListener('abort', () => ctl.abort());
  ctl.signal.addEventListener('abort', () => clearTimeout(t));
  return ctl.signal;
}

// ---------------------------------------------------------------------------
// Proveedores

function claudeClient(cfg: AiConfig) {
  return new Anthropic({ apiKey: cfg.apiKey.trim(), maxRetries: 2, timeout: 180_000 });
}

function claudeSupportsFallback(model: string) {
  return /^claude-(opus-5|fable-5|mythos-5|sonnet-5-5)/.test(model);
}

async function completeClaude(cfg: AiConfig, user: string): Promise<string> {
  const model = cfg.model || PROVIDERS.claude.defaultModel;
  const client = claudeClient(cfg);
  const fallback = claudeSupportsFallback(model);
  try {
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
      output_config: {
        ...(/haiku-4|claude-3/.test(model) ? {} : { effort: 'low' as const }),
        format: { type: 'json_schema', schema: SCHEMA },
      },
      // Si el modelo rechaza la petición, la API la repite con otro modelo automáticamente
      ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new AiError('Claude no quiso responder a esta parte de la lista');
    return msg.content
      .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('');
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AiError('La clave de Claude no es válida', true);
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError('La clave de Claude no tiene permiso para usar este modelo', true);
    if (e instanceof Anthropic.NotFoundError) throw new AiError(`El modelo "${model}" no existe en tu cuenta de Claude`, true);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('Claude: se superó el límite de uso, prueba en un rato');
    if (e instanceof Anthropic.BadRequestError && /credit/i.test(e.message)) throw new AiError('Tu cuenta de Claude no tiene saldo', true);
    if (e instanceof Anthropic.APIError) throw new AiError(`Claude: error ${e.status ?? ''} ${e.message}`.trim());
    throw e;
  }
}

async function completeGemini(cfg: AiConfig, user: string, signal?: AbortSignal): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: cfg.apiKey.trim() });
  const run = async (model: string) => {
    const res = await ai.models.generateContent({
      model,
      contents: user,
      config: {
        systemInstruction: SYSTEM,
        temperature: 0.1,
        responseMimeType: 'application/json',
        abortSignal: withTimeout(120_000, signal),
      },
    });
    return res.text ?? '';
  };
  const model = cfg.model || PROVIDERS.gemini.defaultModel;
  try {
    return await run(model);
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/API key not valid|API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) throw new AiError('La clave de Google no es válida', true);
    if (/not found|404|not supported/i.test(msg)) {
      // El modelo ya no existe: se elige otro disponible automáticamente
      const models = await listModels(cfg);
      const alt = models.find((m) => /flash/.test(m) && !/image|tts|audio|live|thinking/.test(m)) ?? models[0];
      if (alt && alt !== model) return run(alt);
    }
    if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) throw new AiError('Google: se superó el límite gratuito, prueba en un rato');
    throw new AiError(`Google: ${msg.slice(0, 200)}`);
  }
}

async function completeOpenAiCompatible(cfg: AiConfig, user: string, signal?: AbortSignal): Promise<string> {
  const base = (cfg.baseUrl || PROVIDERS[cfg.provider].baseUrl || '').replace(/\/+$/, '');
  const model = cfg.model || PROVIDERS[cfg.provider].defaultModel;
  const name = cfg.provider === 'nvidia' ? 'NVIDIA' : 'El servidor de IA';
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey.trim()}` } : {}) },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 8192,
        messages: [
          { role: 'system', content: `${SYSTEM}\nResponde SOLO con JSON: {"items":[{"id":"...","title":"...","year":0,"type":"movie","collection":""}]}` },
          { role: 'user', content: user },
        ],
      }),
      signal: withTimeout(180_000, signal),
    });
  } catch (e) {
    throw new AiError(`${name} no responde (${(e as Error).message})`, cfg.provider === 'openai');
  }
  if (res.status === 401 || res.status === 403) throw new AiError(`La clave de ${name} no es válida`, true);
  if (res.status === 404) throw new AiError(`El modelo "${model}" no existe en ${name}`, true);
  if (res.status === 429) throw new AiError(`${name}: se superó el límite de uso, prueba en un rato`);
  if (!res.ok) throw new AiError(`${name}: error ${res.status} ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? '';
}

function complete(cfg: AiConfig, user: string, signal?: AbortSignal): Promise<string> {
  switch (cfg.provider) {
    case 'claude':
      return completeClaude(cfg, user);
    case 'gemini':
      return completeGemini(cfg, user, signal);
    default:
      return completeOpenAiCompatible(cfg, user, signal);
  }
}

export async function listModels(cfg: AiConfig): Promise<string[]> {
  if (cfg.provider === 'claude') {
    const out: string[] = [];
    for await (const m of claudeClient(cfg).models.list()) out.push(m.id);
    return out;
  }
  if (cfg.provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey: cfg.apiKey.trim() });
    const out: string[] = [];
    const pager = await ai.models.list();
    for await (const m of pager) {
      if (m.supportedActions && !m.supportedActions.includes('generateContent')) continue;
      if (m.name) out.push(m.name.replace(/^models\//, ''));
    }
    return out.filter((m) => /^gemini/.test(m));
  }
  const base = (cfg.baseUrl || PROVIDERS[cfg.provider].baseUrl || '').replace(/\/+$/, '');
  const res = await fetch(`${base}/models`, {
    headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey.trim()}` } : {},
    signal: withTimeout(20_000),
  });
  if (res.status === 401 || res.status === 403) throw new AiError('La clave no es válida', true);
  if (!res.ok) throw new AiError(`Error ${res.status}`);
  const data = (await res.json()) as { data?: Array<{ id: string }> };
  return (data.data ?? []).map((m) => m.id);
}

/** Comprueba la clave con una petición real y devuelve los modelos disponibles */
export async function testConnection(cfg: AiConfig): Promise<{ ok: boolean; message: string; models: string[] }> {
  try {
    const models = await listModels(cfg);
    const sample = await complete(cfg, JSON.stringify([{ id: 't1', kind: 'movie', guess: 'Interestelar', files: ['Interestelar.2014.1080p.mkv'] }]));
    const parsed = parseHints(sample);
    if (!parsed.length) return { ok: false, message: 'La IA respondió, pero no en el formato esperado. Prueba con otro modelo.', models };
    return { ok: true, message: `Conectado. Prueba: "${parsed[0].title}"${parsed[0].year ? ` (${parsed[0].year})` : ''}`, models };
  } catch (e) {
    return { ok: false, message: e instanceof AiError ? e.message : `No se pudo conectar: ${(e as Error).message}`, models: [] };
  }
}

/** Interpreta la respuesta aunque venga con texto extra o bloques ```json */
export function parseHints(text: string): AiHint[] {
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = t.search(/[[{]/);
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (start < 0 || end < start) return [];
  t = t.slice(start, end + 1);
  let data: unknown;
  try {
    data = JSON.parse(t);
  } catch {
    // Respuesta cortada: se rescatan los objetos completos
    const objs = t.match(/\{[^{}]*"id"[^{}]*\}/g) ?? [];
    data = objs.flatMap((o) => {
      try {
        return [JSON.parse(o)];
      } catch {
        return [];
      }
    });
  }
  const arr = Array.isArray(data) ? data : ((data as { items?: unknown[] })?.items ?? []);
  const types = new Set(['movie', 'series', 'anime', 'documentary', 'show', 'video']);
  const out: AiHint[] = [];
  for (const raw of arr) {
    const r = raw as Record<string, unknown>;
    if (typeof r?.id !== 'string') continue;
    const year = Number(r.year);
    out.push({
      id: r.id,
      title: typeof r.title === 'string' ? r.title.trim() : undefined,
      year: Number.isInteger(year) && year > 1880 && year < 2100 ? year : undefined,
      type: typeof r.type === 'string' && types.has(r.type) ? (r.type as AiHint['type']) : undefined,
      collection: typeof r.collection === 'string' && r.collection.trim() ? r.collection.trim() : undefined,
    });
  }
  return out;
}

/** Pide sugerencias a la IA en lotes. Devuelve lo que se pudo obtener aunque algún lote falle. */
export async function getAiHints(
  candidates: AiCandidate[],
  cfg: AiConfig,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<{ hints: AiHint[]; model: string; error?: string }> {
  const model = cfg.model || PROVIDERS[cfg.provider].defaultModel;
  const BATCH = 60;
  const hints: AiHint[] = [];
  const errors: string[] = [];
  for (let i = 0; i < candidates.length; i += BATCH) {
    if (signal?.aborted) break;
    const batch = candidates.slice(i, i + BATCH).map((c) => ({
      id: c.id,
      tipo: c.kind,
      titulo: c.guess,
      ...(c.year ? { año: c.year } : {}),
      ...(c.folder ? { carpeta: c.folder } : {}),
      archivos: c.files,
    }));
    try {
      let text = await complete(cfg, JSON.stringify(batch), signal);
      let parsed = parseHints(text);
      if (!parsed.length) {
        // Un reintento si la respuesta no se pudo leer
        text = await complete(cfg, JSON.stringify(batch), signal);
        parsed = parseHints(text);
      }
      const ids = new Set(batch.map((b) => b.id));
      hints.push(...parsed.filter((h) => ids.has(h.id)));
    } catch (e) {
      const msg = e instanceof AiError ? e.message : (e as Error).message;
      errors.push(msg);
      if (e instanceof AiError && e.fatal) break;
    }
    onProgress?.(Math.min(i + BATCH, candidates.length), candidates.length);
  }
  return { hints, model, error: errors.length ? [...new Set(errors)].join('; ') : undefined };
}
