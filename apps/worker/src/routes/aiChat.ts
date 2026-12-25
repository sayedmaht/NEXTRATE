import { Hono } from 'hono';
import { z } from 'zod';
import { ChatRequestSchema, type ChatResponse } from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import { optionalAuth } from '../middleware/auth.js';
import { getRuntimeFlags } from '../services/featureFlags.js';
import { runGroqStructured } from '../services/groqClient.js';

export const aiChatRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

const CopilotOutputSchema = z.object({
  reply: z.string(),
  supportLevel: z.number().nullable(),
  resistanceLevel: z.number().nullable(),
});

const COPILOT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'supportLevel', 'resistanceLevel'],
  properties: {
    reply: { type: 'string' },
    supportLevel: { type: ['number', 'null'] },
    resistanceLevel: { type: ['number', 'null'] },
  },
};

const COMPLIANCE_DISCLAIMER =
  'For informational and educational analysis only — not financial advice.';

aiChatRoutes.post('/chat', optionalAuth, async (c) => {
  const flags = await getRuntimeFlags(c.env);
  if (!flags.ai_copilot_chat) {
    return c.json(
      {
        error: 'AI Copilot Chat is temporarily paused by administrator.',
        code: 'FEATURE_DISABLED',
      },
      503,
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = ChatRequestSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: 'Invalid Copilot chat request', details: parsed.error.flatten() },
      400,
    );
  }

  if (!c.env.GROQ_API_KEY?.trim()) {
    return c.json(
      {
        error: 'AI Copilot is not configured in this environment (missing GROQ_API_KEY).',
        code: 'AI_NOT_CONFIGURED',
      },
      503,
    );
  }

  const req = parsed.data;
  const conversationHistory = req.messages
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n');

  const fiatNote = req.fiatContext
    ? `Active Converter Pair: 1 ${req.fiatContext.from} = ${req.fiatContext.rate} ${req.fiatContext.to}.`
    : 'No active fiat conversion pair override.';

  const telemetryNote = req.telemetry
    ? `Live QuantTelemetry JSON: ${JSON.stringify(req.telemetry)}`
    : 'Telemetry is warming up; rely strictly on spotPrice and change24hPercent.';

  try {
    const result = await runGroqStructured({
      env: c.env,
      tier: 'fast',
      schemaName: 'copilot_chat_reply',
      jsonSchema: COPILOT_JSON_SCHEMA,
      zodSchema: CopilotOutputSchema,
      temperature: 0.3,
      maxTokens: 700,
      systemPrompt:
        'You are NextRate AI Copilot, a crisp quantitative currency & crypto market analyst. Answer concisely using ONLY the supplied live spotPrice, fiat conversion rate, and QuantTelemetry indicators (never hallucinate indicator values). Provide actionable educational clarity without giving personalized financial advice.',
      userPrompt: `Asset: ${req.symbol} (${req.timeframe})
Spot Price: ${req.spotPrice}
24h Change %: ${req.change24hPercent ?? 0}%
${fiatNote}
${telemetryNote}

Conversation:
${conversationHistory}`,
    });

    const response: ChatResponse = {
      reply: result.data.reply,
      modelUsed: result.modelUsed,
      keyLevels: {
        support: result.data.supportLevel,
        resistance: result.data.resistanceLevel,
      },
      disclaimer: COMPLIANCE_DISCLAIMER,
    };

    return c.json(response, 200);
  } catch (err) {
    const code =
      err instanceof Error && err.message === 'AI_NOT_CONFIGURED'
        ? 'AI_NOT_CONFIGURED'
        : 'COPILOT_UNAVAILABLE';
    return c.json(
      {
        error: 'AI Copilot is temporarily busy. Please try again shortly.',
        code,
      },
      code === 'AI_NOT_CONFIGURED' ? 503 : 502,
    );
  }
});
