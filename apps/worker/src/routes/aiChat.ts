import { Hono } from 'hono';
import { ChatRequestSchema } from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import { optionalAuth } from '../middleware/auth.js';
import { runCopilotChat } from '../services/aiGateway.js';
import { getRuntimeFlags } from '../services/featureFlags.js';

export const aiChatRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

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

  const response = await runCopilotChat(c.env, parsed.data);
  return c.json(response, 200);
});
