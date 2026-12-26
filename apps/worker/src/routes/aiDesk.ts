import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import {
  DeskRequestSchema,
  GUEST_DAILY_QUICK_SCANS,
  type SSEEvent,
} from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import {
  consumeGuestIpQuota,
  consumeQuickScanQuota,
  isProOrAdmin,
  optionalAuth,
} from '../middleware/auth.js';
import { runSingleCallDesk } from '../services/aiGateway.js';
import { getRuntimeFlags } from '../services/featureFlags.js';

export const aiDeskRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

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
  } else {
    const guestQuota = await consumeGuestIpQuota(
      c.req.raw,
      'quick_scan',
      GUEST_DAILY_QUICK_SCANS,
    );
    if (!guestQuota.allowed) {
      return c.json(
        {
          error: 'Sign in free to unlock more scans or upgrade to Pro',
          code: 'GUEST_LIMIT_REACHED',
        },
        429,
      );
    }
  }

  return streamSSE(c, async (stream) => {
    const emit = async (event: SSEEvent) => {
      await stream.writeSSE({
        event: event.event,
        data: JSON.stringify(event.data),
      });
    };

    try {
      await emit({
        event: 'agent_start',
        data: {
          agent: 'quant',
          label: 'Quant Analyst evaluating live telemetry…',
          model: c.env.GROQ_FAST_MODEL,
        },
      });

      const report = await runSingleCallDesk(c.env, reqData);

      const sequence: Array<{ event: SSEEvent; delayMs: number }> = [
        { event: { event: 'agent_result', data: report.quant }, delayMs: 180 },
        {
          event: {
            event: 'agent_start',
            data: {
              agent: 'bull',
              label: 'Bull Catalyst framing upside trigger…',
              model: report.modelUsed,
            },
          },
          delayMs: 120,
        },
        { event: { event: 'agent_result', data: report.bull }, delayMs: 200 },
        {
          event: {
            event: 'agent_start',
            data: {
              agent: 'bear',
              label: 'Bear Skeptic stress-testing exhaustion & traps…',
              model: report.modelUsed,
            },
          },
          delayMs: 120,
        },
        { event: { event: 'agent_result', data: report.bear }, delayMs: 200 },
        {
          event: {
            event: 'agent_start',
            data: {
              agent: 'risk',
              label: 'Chief Risk Officer synthesizing verdict & safety gates…',
              model: report.modelUsed,
            },
          },
          delayMs: 120,
        },
        { event: { event: 'verdict', data: report.verdict }, delayMs: 100 },
        { event: { event: 'done', data: report }, delayMs: 0 },
      ];

      for (const step of sequence) {
        await emit(step.event);
        if (step.delayMs > 0) {
          await new Promise((r) => setTimeout(r, step.delayMs));
        }
      }
    } catch {
      await emit({
        event: 'error',
        data: {
          code: 'AI_DESK_ERROR',
          message:
            'AI Market Desk encountered an unexpected error. Please retry.',
        },
      });
    }
  });
});
