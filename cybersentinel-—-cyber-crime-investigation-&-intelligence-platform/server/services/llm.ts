import { GoogleGenAI, HarmBlockThreshold, HarmCategory } from '@google/genai';
import db from '../db.ts';

/**
 * Central AI (LLM) integration used by every AI feature of the platform:
 *  - Stage-2 NER entity extraction (entityExtractor.ts)
 *  - Bank-account disambiguation (entityExtractor.ts)
 *  - RAG AI Investigation Assistant (aiRoutes.ts)
 *
 * Two providers are supported, tried in order (AI_PROVIDER_ORDER, default "gemini,groq"):
 *   1. Google Gemini  (GEMINI_API_KEY)  — primary, as described in the paper
 *   2. Groq           (GROQ_API_KEY)    — automatic fallback when Gemini fails
 * Within each provider a chain of models is tried (primary -> fast -> backup).
 *
 * Decoding configuration follows Table IV of the paper:
 *   temperature 0.2 / top-p 0.85 / top-k 40 (top-k is Gemini-only), max 2,048 output tokens,
 *   Gemini safety filters BLOCK_ONLY_HIGH on all four harm categories.
 *
 * A provider that fails completely is skipped for PROVIDER_COOLDOWN_MS so that
 * following requests go straight to the working provider instead of waiting on timeouts.
 */

export type Provider = 'gemini' | 'groq';
export type ModelTier = 'primary' | 'fast';

export const GEMINI_MODELS = {
  primary: process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen',
  fast: process.env.GEMINI_FAST_MODEL?.trim() || 'gemini-3.8-flash',
  backup: process.env.GEMINI_BACKUP_MODEL?.trim() || 'gemini-2.5-flash',
};

export const GROQ_MODELS = {
  primary: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
  fast: process.env.GROQ_FAST_MODEL?.trim() || 'openai/gpt-oss-20b',
  backup: process.env.GROQ_BACKUP_MODEL?.trim() || 'qwen/qwen3.8-27b',
};

const DEFAULT_TEMPERATURE = 0.2;
const TOP_P = 0.85;
const TOP_K = 40;
const MAX_OUTPUT_TOKENS = 2048;
const PER_CALL_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 25_000;
// Groq free tier allows ~8,000 tokens per minute per model, so Groq requests are kept smaller.
const GROQ_MAX_INPUT_CHARS = Number(process.env.GROQ_MAX_INPUT_CHARS) || 14_000;
const GROQ_MAX_OUTPUT_TOKENS = Number(process.env.GROQ_MAX_OUTPUT_TOKENS) || 1024;
const PROVIDER_COOLDOWN_MS = Number(process.env.AI_PROVIDER_COOLDOWN_MS) || 60_000;

const GEMINI_SAFETY_SETTINGS = [
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH }));

export interface AiCallOptions {
  tier: ModelTier;
  systemInstruction: string;
  contents: string;
  /** Shorter version of contents for providers with small request limits (Groq). */
  compactContents?: string;
  /** JSON schema; when set the model must answer with JSON matching it. */
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface AiCallResult {
  text: string;
  provider: Provider;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

// ---------------------------------------------------------------- configuration

function cleanKey(value: string | undefined, placeholder: string): string | null {
  const key = value?.trim();
  if (!key || key === placeholder) return null;
  return key;
}

export function getGeminiApiKey(): string | null {
  return cleanKey(process.env.GEMINI_API_KEY, 'MY_GEMINI_API_KEY');
}

export function getGroqApiKey(): string | null {
  return cleanKey(process.env.GROQ_API_KEY, 'MY_GROQ_API_KEY');
}

export function configuredProviders(): Provider[] {
  const order = (process.env.AI_PROVIDER_ORDER || 'gemini,groq')
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is Provider => p === 'gemini' || p === 'groq');
  return Array.from(new Set(order)).filter((p) => (p === 'gemini' ? getGeminiApiKey() : getGroqApiKey()));
}

export function isAiConfigured(): boolean {
  return configuredProviders().length > 0;
}

/** RAG temperature from Settings (admin-editable), defaulting to the paper's 0.2. */
export function getConfiguredTemperature(): number {
  try {
    const row = db.prepare("SELECT value FROM system_settings WHERE key = 'rag_temperature'").get() as
      | { value: string }
      | undefined;
    const v = Number(row?.value);
    if (Number.isFinite(v) && v >= 0 && v <= 1) return v;
  } catch {
    // fall through to default
  }
  return DEFAULT_TEMPERATURE;
}

function modelChain(models: { primary: string; fast: string; backup: string }, tier: ModelTier): string[] {
  const order = tier === 'fast' ? [models.fast, models.backup, models.primary] : [models.primary, models.fast, models.backup];
  return Array.from(new Set(order.filter(Boolean)));
}

// ---------------------------------------------------------------- providers

let geminiClient: GoogleGenAI | null = null;

async function callGemini(model: string, o: AiCallOptions): Promise<AiCallResult> {
  if (!geminiClient) geminiClient = new GoogleGenAI({ apiKey: getGeminiApiKey()! });
  const response = await geminiClient.models.generateContent({
    model,
    contents: o.contents,
    config: {
      systemInstruction: o.systemInstruction,
      temperature: o.temperature ?? getConfiguredTemperature(),
      topP: TOP_P,
      topK: TOP_K,
      maxOutputTokens: o.maxOutputTokens ?? MAX_OUTPUT_TOKENS,
      safetySettings: GEMINI_SAFETY_SETTINGS,
      ...(o.responseSchema ? { responseMimeType: 'application/json', responseSchema: o.responseSchema } : {}),
      httpOptions: { timeout: PER_CALL_TIMEOUT_MS },
    },
  });
  const text = (response.text ?? '').trim();
  if (!text) throw new Error('empty response (possibly blocked by safety filters)');
  return {
    text,
    provider: 'gemini',
    model,
    promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
    completionTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

async function callGroq(model: string, o: AiCallOptions): Promise<AiCallResult> {
  // Groq's JSON mode takes no schema, so the schema is spelled out in the system prompt.
  const system = o.responseSchema
    ? `${o.systemInstruction}\n\nRespond ONLY with a single JSON object (no prose, no markdown) that matches this JSON schema:\n${JSON.stringify(o.responseSchema)}`
    : o.systemInstruction;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PER_CALL_TIMEOUT_MS);
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${getGroqApiKey()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: (o.compactContents ?? o.contents).slice(0, GROQ_MAX_INPUT_CHARS) },
        ],
        temperature: o.temperature ?? getConfiguredTemperature(),
        top_p: TOP_P,
        max_tokens: Math.min(o.maxOutputTokens ?? MAX_OUTPUT_TOKENS, GROQ_MAX_OUTPUT_TOKENS),
        ...(o.responseSchema ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    const body = (await resp.json().catch(() => ({}))) as {
      error?: { message?: string };
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${body.error?.message ?? 'Groq request failed'}`);
    }
    const text = (body.choices?.[0]?.message?.content ?? '').trim();
    if (!text) throw new Error('empty response');
    return {
      text,
      provider: 'groq',
      model,
      promptTokens: body.usage?.prompt_tokens ?? 0,
      completionTokens: body.usage?.completion_tokens ?? 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- orchestration

const providerDownUntil = new Map<Provider, number>();
// Individual models that just failed (e.g. overloaded) are moved to the end of the chain for a while.
const modelDownUntil = new Map<string, number>();

function healthyFirst(provider: Provider, chain: string[]): string[] {
  const now = Date.now();
  const isDown = (m: string) => (modelDownUntil.get(`${provider}/${m}`) ?? 0) > now;
  return [...chain.filter((m) => !isDown(m)), ...chain.filter(isDown)];
}

/**
 * Generates a completion, trying each configured provider (Gemini, then Groq)
 * and each model in that provider's chain. Throws only when everything fails.
 */
export async function generateWithAI(options: AiCallOptions): Promise<AiCallResult> {
  const providers = configuredProviders();
  if (providers.length === 0) {
    throw new Error('No AI provider configured. Set GEMINI_API_KEY and/or GROQ_API_KEY.');
  }

  // Providers in cooldown are tried last rather than skipped, so a request never fails
  // just because of the cooldown.
  const now = Date.now();
  const ordered = [
    ...providers.filter((p) => (providerDownUntil.get(p) ?? 0) <= now),
    ...providers.filter((p) => (providerDownUntil.get(p) ?? 0) > now),
  ];

  const errors: string[] = [];
  for (const provider of ordered) {
    const chain = healthyFirst(provider, modelChain(provider === 'gemini' ? GEMINI_MODELS : GROQ_MODELS, options.tier));
    for (const model of chain) {
      try {
        const result = provider === 'gemini' ? await callGemini(model, options) : await callGroq(model, options);
        providerDownUntil.delete(provider);
        modelDownUntil.delete(`${provider}/${model}`);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${provider}/${model}: ${msg.slice(0, 160)}`);
        modelDownUntil.set(`${provider}/${model}`, Date.now() + PROVIDER_COOLDOWN_MS);
        console.warn(`[AI] ${provider}/${model} failed: ${msg.slice(0, 200)}`);
      }
    }
    providerDownUntil.set(provider, Date.now() + PROVIDER_COOLDOWN_MS);
  }

  throw new Error(`All AI providers failed. ${errors.join(' | ')}`);
}

export interface ProviderStatus {
  provider: Provider;
  configured: boolean;
  reachable: boolean;
  model: string | null;
  error: string | null;
}

/** Health check of each provider independently (used by GET /api/ai/status). */
export async function checkProviders(): Promise<ProviderStatus[]> {
  const probe: AiCallOptions = {
    tier: 'fast',
    systemInstruction: 'You are a health check. Reply with the single word OK.',
    contents: 'Health check',
    maxOutputTokens: 256,
  };
  const check = async (provider: Provider): Promise<ProviderStatus> => {
    const configured = provider === 'gemini' ? Boolean(getGeminiApiKey()) : Boolean(getGroqApiKey());
    if (!configured) return { provider, configured, reachable: false, model: null, error: 'API key not configured' };
    const chain = modelChain(provider === 'gemini' ? GEMINI_MODELS : GROQ_MODELS, 'fast');
    let lastError = '';
    for (const model of chain) {
      try {
        const r = provider === 'gemini' ? await callGemini(model, probe) : await callGroq(model, probe);
        return { provider, configured, reachable: true, model: r.model, error: null };
      } catch (err) {
        lastError = err instanceof Error ? err.message.slice(0, 200) : String(err);
      }
    }
    return { provider, configured, reachable: false, model: null, error: lastError };
  };
  return Promise.all((['gemini', 'groq'] as Provider[]).map(check));
}
