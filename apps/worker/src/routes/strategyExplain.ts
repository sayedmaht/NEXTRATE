import { Hono } from 'hono';
import { StrategyExplainRequestSchema } from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import {
  consumeStrategyExplainQuota,
  isProOrAdmin,
  optionalAuth,
} from '../middleware/auth.js';
import { runStrategyExplain } from '../services/aiGateway.js';

export const strategyExplainRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

strategyExplainRoutes.post('/strategy-explain', optionalAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = StrategyExplainRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Invalid strategy explain request', details: parsed.error.flatten() },
      400,
    );
  }

  const profile = c.get('profile');
  if (profile && !isProOrAdmin(profile)) {
    const quota = await consumeStrategyExplainQuota(c.env, profile);
    if (!quota.allowed) {
      return c.json(
        {
          error:
            'Daily free Playbook explainer (1/day) reached. Upgrade to Pro for unlimited explanations.',
          code: 'DAILY_LIMIT_REACHED',
        },
        429,
      );
    }
  }

  const explanation = await runStrategyExplain(c.env, parsed.data);
  return c.json(explanation, 200, { 'Cache-Control': 'no-store' });
});
