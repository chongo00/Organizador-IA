// IA opcional: mejora títulos, años, sagas y tipo (serie/anime/documental) a partir de los NOMBRES de archivo.
// Nunca se envía el contenido de los archivos. Si la IA falla, el plan sin IA sigue siendo válido.

import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { L } from '../shared/i18n';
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

/** key: clave mala; model: el modelo no existe; limit: límite de uso; net: sin conexión; other: el resto */
export type AiErrorKind = 'key' | 'model' | 'limit' | 'net' | 'other';

export class AiError extends Error {
  constructor(
    message: string,
    public fatal = false,
    public kind: AiErrorKind = 'other',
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

function isTimeout(e: unknown) {
  const name = (e as Error)?.name;
  return name === 'AbortError' || name === 'TimeoutError';
}

/** fetch solo dice "fetch failed": la causa real viene en e.cause */
export function describeNetError(e: unknown): string {
  if (isTimeout(e)) return L('tardó demasiado en responder', 'took too long to respond');
  const err = e as Error & { code?: string; cause?: { code?: string; message?: string } };
  const code = err?.cause?.code ?? err?.code ?? '';
  if (/ENOTFOUND|EAI_AGAIN/.test(code)) return L('no se encuentra el servidor, revisa tu conexión a internet', 'the server cannot be found, check your internet connection');
  if (/ECONNREFUSED/.test(code)) return L('el servidor rechazó la conexión', 'the server refused the connection');
  if (/ECONNRESET|ETIMEDOUT|UND_ERR_SOCKET|UND_ERR_CONNECT_TIMEOUT/.test(code)) return L('la conexión se cortó, prueba otra vez', 'the connection dropped, try again');
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/.test(code)) {
    return L('un antivirus o un proxy está interceptando la conexión segura', 'an antivirus or a proxy is intercepting the secure connection');
  }
  const detail = err?.cause?.message ?? err?.message ?? String(e);
  return code && !detail.includes(code) ? `${detail} (${code})` : detail;
}

function serverName(cfg: AiConfig) {
  return cfg.provider === 'nvidia' ? 'NVIDIA' : L('El servidor de IA', 'The AI server');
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
    if (msg.stop_reason === 'refusal') throw new AiError(L('Claude no quiso responder a esta parte de la lista', 'Claude declined to answer this part of the list'));
    return msg.content
      .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('');
  } catch (e) {
    throw claudeError(e, model);
  }
}

function claudeError(e: unknown, model: string): unknown {
  if (e instanceof Anthropic.AuthenticationError) return new AiError(L('La clave de Claude no es válida', 'The Claude key is not valid'), true, 'key');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError(L('La clave de Claude no tiene permiso para usar este modelo', 'The Claude key is not allowed to use this model'), true, 'key');
  if (e instanceof Anthropic.NotFoundError) return new AiError(L(`El modelo "${model}" no existe en tu cuenta de Claude`, `The model "${model}" does not exist in your Claude account`), true, 'model');
  if (e instanceof Anthropic.RateLimitError) return new AiError(L('Claude: se superó el límite de uso, prueba en un rato', 'Claude: usage limit reached, try again in a while'), false, 'limit');
  if (e instanceof Anthropic.BadRequestError && /credit/i.test(e.message)) return new AiError(L('Tu cuenta de Claude no tiene saldo', 'Your Claude account has no credit'), true, 'key');
  if (e instanceof Anthropic.APIConnectionError) return new AiError(L(`Claude no responde: ${describeNetError(e.cause ?? e)}`, `Claude is not responding: ${describeNetError(e.cause ?? e)}`), false, 'net');
  if (e instanceof Anthropic.APIError) return new AiError(`Claude: error ${e.status ?? ''} ${e.message}`.trim());
  return e;
}

/** Traduce los errores de Google según el motivo que indican (reason), no solo por el código */
export function geminiError(e: unknown): AiError {
  const msg = String((e as Error)?.message ?? e);
  if (/SERVICE_DISABLED|has not been used in project|is disabled/i.test(msg)) {
    return new AiError(L('La API de Gemini no está activada en el proyecto de esta clave. Crea la clave desde Google AI Studio o activa la API en Google Cloud.', 'The Gemini API is not enabled in this key\'s project. Create the key in Google AI Studio or enable the API in Google Cloud.'), true, 'key');
  }
  if (/API_KEY_SERVICE_BLOCKED|are blocked/i.test(msg)) {
    return new AiError(L('Esta clave de Google está restringida y no puede usar la API de Gemini. Quita la restricción en Google AI Studio o crea otra.', 'This Google key is restricted and cannot use the Gemini API. Remove the restriction in Google AI Studio or create another one.'), true, 'key');
  }
  if (/location is not supported/i.test(msg)) return new AiError(L('Google no ofrece la API de Gemini en tu país.', 'Google does not offer the Gemini API in your country.'), true, 'key');
  if (/API key not valid|API_KEY_INVALID|ACCESS_TOKEN_TYPE_UNSUPPORTED|API key expired|UNAUTHENTICATED/i.test(msg)) {
    return new AiError(
      L('Google no reconoce esta clave. Si la acabas de crear, espera unos minutos y vuelve a probar. Si sigue igual, cópiala de nuevo en Google AI Studio con el botón de copiar.', 'Google does not recognize this key. If you just created it, wait a few minutes and try again. If nothing changes, copy it again in Google AI Studio with the copy button.'),
      true,
      'key',
    );
  }
  if (/PERMISSION_DENIED|403/.test(msg)) return new AiError(L(`Google no da permiso a esta clave: ${googleDetail(msg)}`, `Google denies this key permission: ${googleDetail(msg)}`), true, 'key');
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) return new AiError(L('Google: se superó el límite gratuito, prueba en un rato', 'Google: free limit reached, try again in a while'), false, 'limit');
  if (/fetch failed/i.test(msg)) return new AiError(L(`Google no responde: ${describeNetError(e)}`, `Google is not responding: ${describeNetError(e)}`), false, 'net');
  return new AiError(`Google: ${googleDetail(msg)}`);
}

/** El "message" que viene dentro del JSON de error de Google, o el texto tal cual */
function googleDetail(msg: string) {
  return (msg.match(/"message"\s*:\s*"([^"]+)"/)?.[1] ?? msg).slice(0, 200);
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
    const err = geminiError(e);
    if (err.kind === 'other' && /not found|404|not supported/i.test(String((e as Error)?.message ?? e))) {
      // El modelo ya no existe: se elige otro disponible automáticamente
      const models = await listModels(cfg);
      const alt = models.find((m) => /flash/.test(m) && !/image|tts|audio|live|thinking/.test(m)) ?? models[0];
      if (alt && alt !== model) return run(alt);
    }
    throw err;
  }
}

async function completeOpenAiCompatible(cfg: AiConfig, user: string, signal?: AbortSignal): Promise<string> {
  const base = (cfg.baseUrl || PROVIDERS[cfg.provider].baseUrl || '').replace(/\/+$/, '');
  const model = cfg.model || PROVIDERS[cfg.provider].defaultModel;
  const name = serverName(cfg);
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
    if (signal?.aborted) throw e;
    // Un modelo lento no significa que no haya conexión: se puede probar con otro
    const kind = isTimeout(e) ? 'other' : 'net';
    throw new AiError(L(`${name} no responde: ${describeNetError(e)}`, `${name} is not responding: ${describeNetError(e)}`), cfg.provider === 'openai' && kind === 'net', kind);
  }
  if (res.status === 401 || res.status === 403) throw new AiError(L(`La clave de ${name} no es válida`, `The ${name} key is not valid`), true, 'key');
  if (res.status === 429) throw new AiError(L(`${name}: se superó el límite de uso, prueba en un rato`, `${name}: usage limit reached, try again in a while`), false, 'limit');
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300);
    const gone = res.status === 404 || res.status === 410 || (/model|function/i.test(body) && /not found|does not exist|unknown|not available|deprecated|retired/i.test(body));
    if (gone) throw new AiError(L(`El modelo "${model}" no está disponible en ${name}`, `The model "${model}" is not available on ${name}`), true, 'model');
    throw new AiError(`${name}: error ${res.status} ${body}`.trim());
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string | null } }> };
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
    try {
      for await (const m of claudeClient(cfg).models.list()) out.push(m.id);
    } catch (e) {
      throw claudeError(e, cfg.model || PROVIDERS.claude.defaultModel);
    }
    return out;
  }
  if (cfg.provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey: cfg.apiKey.trim() });
    const out: string[] = [];
    try {
      const pager = await ai.models.list();
      for await (const m of pager) {
        if (m.supportedActions && !m.supportedActions.includes('generateContent')) continue;
        if (m.name) out.push(m.name.replace(/^models\//, ''));
      }
    } catch (e) {
      throw geminiError(e);
    }
    return out.filter((m) => /^gemini/.test(m));
  }
  const base = (cfg.baseUrl || PROVIDERS[cfg.provider].baseUrl || '').replace(/\/+$/, '');
  let res: Response;
  try {
    res = await fetch(`${base}/models`, {
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey.trim()}` } : {},
      signal: withTimeout(20_000),
    });
  } catch (e) {
    throw new AiError(L(`${serverName(cfg)} no responde: ${describeNetError(e)}`, `${serverName(cfg)} is not responding: ${describeNetError(e)}`), false, 'net');
  }
  if (res.status === 401 || res.status === 403) throw new AiError(L(`La clave de ${serverName(cfg)} no es válida`, `The ${serverName(cfg)} key is not valid`), true, 'key');
  if (!res.ok) throw new AiError(L(`${serverName(cfg)}: error ${res.status} al pedir la lista de modelos`, `${serverName(cfg)}: error ${res.status} while fetching the model list`));
  const data = (await res.json()) as { data?: Array<{ id: string }> };
  return (data.data ?? []).map((m) => m.id);
}

// Modelos de NVIDIA que no sirven para conversar (embeddings, filtros, visión, código...)
const NOT_CHAT = /embed|retriev|rerank|guard|safety|reward|clip|detector|pii|gliner|translate|calibration|decider|decision|starcoder|coder|laguna|riva|cosmos|parakeet|whisper|tts|asr|ocr|video|image|vlm/i;

/**
 * Modelos a probar, en orden: el elegido si sigue existiendo, luego los recomendados que existan
 * y luego cualquier otro de conversación. El catálogo de NVIDIA cambia a menudo.
 */
export function modelCandidates(provider: AiProviderId, wanted: string | undefined, available: string[]): string[] {
  const fallback = wanted || PROVIDERS[provider].defaultModel;
  if (provider !== 'nvidia' || !available.length) return [fallback];
  const have = new Set(available);
  const out: string[] = [];
  if (wanted && have.has(wanted)) out.push(wanted);
  for (const m of PROVIDERS[provider].suggested) if (have.has(m)) out.push(m);
  for (const m of available) if (!NOT_CHAT.test(m)) out.push(m);
  return out.length ? [...new Set(out)] : [fallback];
}

/** El modelo con el que se va a trabajar: el elegido o, si ya no existe, otro disponible */
export async function resolveModel(cfg: AiConfig): Promise<string> {
  const wanted = cfg.model || PROVIDERS[cfg.provider].defaultModel;
  if (cfg.provider !== 'nvidia') return wanted;
  try {
    return modelCandidates(cfg.provider, cfg.model, await listModels(cfg))[0];
  } catch {
    return wanted;
  }
}

const SAMPLE = JSON.stringify([{ id: 't1', kind: 'movie', guess: 'Interestelar', files: ['Interestelar.2014.1080p.mkv'] }]);

/**
 * Comprueba la clave con una petición real y devuelve los modelos disponibles.
 * Si el modelo elegido ya no existe, prueba otros y devuelve en `model` el que funcionó.
 */
export async function testConnection(cfg: AiConfig): Promise<{ ok: boolean; message: string; models: string[]; model?: string }> {
  const wanted = cfg.model || PROVIDERS[cfg.provider].defaultModel;
  let models: string[];
  try {
    models = await listModels(cfg);
  } catch (e) {
    return { ok: false, message: e instanceof AiError ? e.message : L(`No se pudo conectar: ${describeNetError(e)}`, `Could not connect: ${describeNetError(e)}`), models: [] };
  }
  const tries = modelCandidates(cfg.provider, cfg.model, models).slice(0, 3);
  const problems: string[] = [];
  for (const model of tries) {
    try {
      const parsed = parseHints(await complete({ ...cfg, model }, SAMPLE, withTimeout(60_000)));
      if (!parsed.length) {
        problems.push(L(`"${model}" no respondió en el formato esperado`, `"${model}" did not answer in the expected format`));
        continue;
      }
      const year = parsed[0].year ? ` (${parsed[0].year})` : '';
      const gone = models.includes(wanted) ? '' : L(`El modelo "${wanted}" ya no existe. `, `The model "${wanted}" no longer exists. `);
      const switched = model !== wanted ? gone + L(`Ahora uso ${model}. `, `Now using ${model}. `) : '';
      return { ok: true, message: L(`${switched}Conectado. Prueba: "${parsed[0].title}"${year}`, `${switched}Connected. Test: "${parsed[0].title}"${year}`), models, ...(model !== wanted ? { model } : {}) };
    } catch (e) {
      if (isTimeout(e)) {
        problems.push(L(`"${model}" tardó demasiado en responder`, `"${model}" took too long to respond`));
        continue;
      }
      const err = e instanceof AiError ? e : new AiError(L(`No se pudo conectar: ${describeNetError(e)}`, `Could not connect: ${describeNetError(e)}`), false, 'net');
      // Con la clave mala, sin conexión o sin cupo, cambiar de modelo no arregla nada
      if (err.kind === 'key' || err.kind === 'net' || err.kind === 'limit') return { ok: false, message: err.message, models };
      problems.push(err.message);
    }
  }
  const message = problems.length > 1 ? L(`Ningún modelo funcionó. ${problems.join('. ')}`, `No model worked. ${problems.join('. ')}`) : (problems[0] ?? L('No hay modelos disponibles', 'No models available'));
  return { ok: false, message, models };
}

/** Interpreta la respuesta aunque venga con texto extra, razonamiento <think> o bloques ```json */
export function parseHints(text: string): AiHint[] {
  let t = text
    .replace(/<think>[\s\S]*?(<\/think>|$)/gi, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '');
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
  const model = await resolveModel(cfg);
  cfg = { ...cfg, model };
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
