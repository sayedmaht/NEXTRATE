import { Hono } from 'hono';
import { UpdateFeatureFlagSchema } from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import { requireAuth } from '../middleware/auth.js';
import { getAiCreditSavingsTelemetry } from '../services/aiGateway.js';
import { getRuntimeFlags, setRuntimeFlag } from '../services/featureFlags.js';

export const adminRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

adminRoutes.get('/config/flags', async (c) => {
  const flags = await getRuntimeFlags(c.env);
  return c.json(
    { flags, fetchedAt: Date.now() },
    200,
    { 'Cache-Control': 'public, max-age=30' },
  );
});

adminRoutes.get('/admin/stats', requireAuth, async (c) => {
  if (!c.get('isAdmin') && !c.get('profile')?.is_admin) {
    return c.json(
      { error: 'Admin privileges required', code: 'FORBIDDEN' },
      403,
    );
  }

  const flags = await getRuntimeFlags(c.env);
  return c.json(
    {
      aiCredits: getAiCreditSavingsTelemetry(),
      flags,
      providers: {
        groq: Boolean(c.env.GROQ_API_KEY?.trim()),
        gemini: Boolean(c.env.GEMINI_API_KEY?.trim()),
        openrouter: Boolean(c.env.OPENROUTER_API_KEY?.trim()),
        cfAiGateway: Boolean(c.env.CF_AI_GATEWAY_URL?.trim()),
        telegramBot: Boolean(c.env.TELEGRAM_BOT_TOKEN?.trim()),
      },
      timestamp: Date.now(),
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
});

adminRoutes.post('/admin/flags', requireAuth, async (c) => {
  const profile = c.get('profile');
  if (!c.get('isAdmin') && !profile?.is_admin) {
    return c.json(
      { error: 'Admin privileges required', code: 'FORBIDDEN' },
      403,
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = UpdateFeatureFlagSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Invalid feature flag payload', details: parsed.error.flatten() },
      400,
    );
  }

  try {
    const flags = await setRuntimeFlag(
      c.env,
      parsed.data.key,
      parsed.data.enabled,
    );
    return c.json({ flags, updatedAt: Date.now() }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch {
    return c.json(
      { error: 'Unable to update feature flag in Supabase' },
      502,
    );
  }
});
