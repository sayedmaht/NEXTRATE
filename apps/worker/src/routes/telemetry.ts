import { Hono } from 'hono';
import { ClientErrorReportSchema } from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import { persistErrorLog } from '../services/errorLogger.js';

export const telemetryRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

telemetryRoutes.post('/error', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = ClientErrorReportSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid error report payload' }, 400);
  }

  c.executionCtx.waitUntil(persistErrorLog(c.env, parsed.data));
  return c.json({ recorded: true }, 202, { 'Cache-Control': 'no-store' });
});
