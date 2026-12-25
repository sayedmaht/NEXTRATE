import type { z } from 'zod';
import type { Env } from '../types.js';

export type ModelTier = 'fast' | 'deep';

export interface GroqStructuredOptions<T extends z.ZodTypeAny> {
  env: Env;
  tier: ModelTier;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  zodSchema: T;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

const DEFAULT_DEEP_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_FAST_MODEL = 'openai/gpt-oss-20b';
const DEFAULT_FALLBACK_MODEL = 'qwen/qwen3.8-27b';

export function buildModelChain(env: Env, tier: ModelTier): string[] {
  const deep = env.GROQ_DEEP_MODEL?.trim() || DEFAULT_DEEP_MODEL;
  const fast = env.GROQ_FAST_MODEL?.trim() || DEFAULT_FAST_MODEL;
  const fallback = env.GROQ_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;

  const raw =
    tier === 'deep' ? [deep, fast, fallback] : [fast, fallback, deep];

  return Array.from(new Set(raw.filter(Boolean)));
}

interface GroqChoiceResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

async function callGroqModel(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  useStrictSchema: boolean;
  temperature: number;
  maxTokens: number;
}): Promise<{ ok: true; rawText: string } | { ok: false; status: number }> {
  const responseFormat = params.useStrictSchema
    ? {
        type: 'json_schema',
        json_schema: {
          name: params.schemaName,
          strict: true,
          schema: params.jsonSchema,
        },
      }
    : { type: 'json_object' };

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: params.model,
      temperature: params.temperature,
      max_tokens: params.maxTokens,
      response_format: responseFormat,
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const payload = (await res.json()) as GroqChoiceResponse;
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    return { ok: false, status: 502 };
  }

  return { ok: true, rawText: content };
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('Malformed JSON payload');
  }
}

export async function runGroqStructured<T extends z.ZodTypeAny>(
  options: GroqStructuredOptions<T>,
): Promise<{ data: z.infer<T>; modelUsed: string }> {
  const apiKey = options.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('AI_NOT_CONFIGURED');
  }

  const chain = buildModelChain(options.env, options.tier);
  const temperature = options.temperature ?? 0.25;
  const maxTokens = options.maxTokens ?? 1100;

  for (const model of chain) {
    // Attempt 1: strict JSON schema
    const strictAttempt = await callGroqModel({
      apiKey,
      model,
      systemPrompt: options.systemPrompt,
      userPrompt: options.userPrompt,
      schemaName: options.schemaName,
      jsonSchema: options.jsonSchema,
      useStrictSchema: true,
      temperature,
      maxTokens,
    }).catch(() => ({ ok: false as const, status: 504 }));

    if (strictAttempt.ok) {
      try {
        const parsed = extractJsonObject(strictAttempt.rawText);
        const validated = options.zodSchema.parse(parsed);
        return { data: validated, modelUsed: model };
      } catch {
        // Fall through to json_object retry or next model
      }
    }

    // Attempt 2 on HTTP 400 (e.g. if a fallback model does not support strict json_schema)
    if (!strictAttempt.ok && strictAttempt.status === 400) {
      const jsonModeAttempt = await callGroqModel({
        apiKey,
        model,
        systemPrompt: `${options.systemPrompt}\nReturn ONLY valid JSON matching the requested fields.`,
        userPrompt: options.userPrompt,
        schemaName: options.schemaName,
        jsonSchema: options.jsonSchema,
        useStrictSchema: false,
        temperature,
        maxTokens,
      }).catch(() => ({ ok: false as const, status: 504 }));

      if (jsonModeAttempt.ok) {
        try {
          const parsed = extractJsonObject(jsonModeAttempt.rawText);
          const validated = options.zodSchema.parse(parsed);
          return { data: validated, modelUsed: model };
        } catch {
          // Move to next model in chain
        }
      }
    }

    // Retry next model on 400, 404, 429, or 5xx
    if (
      !strictAttempt.ok &&
      strictAttempt.status !== 400 &&
      strictAttempt.status !== 404 &&
      strictAttempt.status !== 429 &&
      strictAttempt.status < 500
    ) {
      break;
    }
  }

  throw new Error('AI_UPSTREAM_UNAVAILABLE');
}
