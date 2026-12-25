import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import {
  DeskRequestSchema,
  type DeskReport,
  type SSEEvent,
} from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import {
  consumeQuickScanQuota,
  isProOrAdmin,
  optionalAuth,
} from '../middleware/auth.js';
import { orchestrateDesk } from '../services/agentOrchestrator.js';
import { getRuntimeFlags } from '../services/featureFlags.js';

export const aiDeskRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

function buildDeskCacheRequest(
  symbol: string,
  timeframe: string,
  mode: string,
): Request {
  const safeSymbol = encodeURIComponent(symbol.toUpperCase());
  const safeTf = encodeURIComponent(timeframe);
  const safeMode = encodeURIComponent(mode);
  return new Request(
    `https://cache.nextrate.internal/v2/ai-desk/${safeSymbol}/${safeTf}/${safeMode}`,
    { method: 'GET' },
  );
}

aiDeskRoutes.post('/desk', optionalAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = DeskRequestSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: 'Invalid AI Market Desk payload',
        details: parsed.error.flatten(),
      },
      400,
    );
  }

  const reqData = parsed.data;
  const user = c.get('user');
  const profile = c.get('profile');

  // Entitlement & runtime kill-switch enforcement
  if (reqData.mode === 'deep') {
    const flags = await getRuntimeFlags(c.env);
    if (!flags.ai_deep_desk) {
      return c.json(
        {
          error: 'Deep 4-Agent AI Desk is temporarily paused by administrator.',
          code: 'FEATURE_DISABLED',
        },
        503,
      );
    }
    if (!user) {
      return c.json(
        {
          error: 'Sign in with a Pro or Admin account to run Deep Desk mode.',
          code: 'AUTH_REQUIRED',
        },
        401,
      );
    }
    if (!isProOrAdmin(profile)) {
      return c.json(
        {
          error:
            'Deep 4-Agent Desk (gpt-oss-120b) is a NextRate Pro feature. Upgrade or use Quick Scan.',
          code: 'PRO_REQUIRED',
        },
        403,
      );
    }
  } else if (profile) {
    const quota = await consumeQuickScanQuota(c.env, profile);
    if (!quota.allowed) {
      return c.json(
        {
          error:
            'Daily free Quick Scan limit (3/day) reached. Upgrade to Pro for unlimited scans.',
          code: 'DAILY_LIMIT_REACHED',
        },
        429,
      );
    }
  }

  if (!c.env.GROQ_API_KEY?.trim()) {
    return c.json(
      {
        error: 'AI Market Desk is not configured in this environment (missing GROQ_API_KEY).',
        code: 'AI_NOT_CONFIGURED',
      },
      503,
    );
  }

  const cacheKey = buildDeskCacheRequest(
    reqData.symbol,
    reqData.timeframe,
    reqData.mode,
  );
  const cache = (caches as unknown as { default?: Cache }).default;
  const cachedResp = cache ? await cache.match(cacheKey) : undefined;

  let cachedReport: DeskReport | null = null;
  if (cachedResp) {
    cachedReport = (await cachedResp.json().catch(() => null)) as DeskReport | null;
  }

  return streamSSE(c, async (stream) => {
    const emit = async (event: SSEEvent) => {
      await stream.writeSSE({
        event: event.event,
        data: JSON.stringify(event.data),
      });
    };

    try {
      if (cachedReport) {
        const replayEvents: SSEEvent[] = [
          {
            event: 'agent_start',
            data: {
              agent: 'quant',
              label: 'Quant Analyst evaluating live telemetry…',
              model: cachedReport.modelUsed,
            },
          },
          { event: 'agent_result', data: cachedReport.quant },
          {
            event: 'agent_start',
            data: {
              agent: 'bull',
              label: 'Bull Catalyst framing upside trigger…',
              model: cachedReport.modelUsed,
            },
          },
          { event: 'agent_result', data: cachedReport.bull },
          {
            event: 'agent_start',
            data: {
              agent: 'bear',
              label: 'Bear Skeptic stress-testing exhaustion & traps…',
              model: cachedReport.modelUsed,
            },
          },
          { event: 'agent_result', data: cachedReport.bear },
          {
            event: 'agent_start',
            data: {
              agent: 'risk',
              label: 'Chief Risk Officer synthesizing verdict & safety gates…',
              model: cachedReport.modelUsed,
            },
          },
          { event: 'verdict', data: cachedReport.verdict },
          { event: 'done', data: { ...cachedReport, cached: true } },
        ];

        for (const ev of replayEvents) {
          await emit(ev);
          await new Promise((r) => setTimeout(r, 40));
        }
        return;
      }

      const freshReport = await orchestrateDesk(c.env, reqData, emit);

      if (cache) {
        await cache.put(
          cacheKey,
          new Response(JSON.stringify(freshReport), {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'public, max-age=25',
            },
          }),
        );
      }
    } catch (err) {
      const code =
        err instanceof Error && err.message === 'AI_NOT_CONFIGURED'
          ? 'AI_NOT_CONFIGURED'
          : 'AI_DESK_ERROR';
      await emit({
        event: 'error',
        data: {
          code,
          message:
            code === 'AI_NOT_CONFIGURED'
              ? 'AI provider credentials are missing on the server.'
              : 'AI Market Desk encountered an upstream delay. Please retry in a few seconds.',
        },
      });
    }
  });
});
