import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env, HonoVariables } from './types.js';
import { requireAuth } from './middleware/auth.js';
import { marketRoutes } from './routes/market.js';
import { aiDeskRoutes } from './routes/aiDesk.js';
import { aiChatRoutes } from './routes/aiChat.js';
import { billingRoutes } from './routes/billing.js';

const app = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

// Security headers across all responses
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
});

// Configurable CORS origins
app.use('/api/*', async (c, next) => {
  const configured = (c.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const middleware = cors({
    origin: (origin) => {
      if (!origin) return '*';
      if (configured.includes('*') || configured.includes(origin)) {
        return origin;
      }
      if (
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:')
      ) {
        return origin;
      }
      return '';
    },
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  });

  return middleware(c, next);
});

function isSafePublicAnonKey(key: string): boolean {
  if (!key || key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payloadJson = atob(
        parts[1].replace(/-/g, '+').replace(/_/g, '/'),
      );
      const payload = JSON.parse(payloadJson) as { role?: string };
      if (payload.role === 'service_role') return false;
    } catch {
      return false;
    }
  }
  return true;
}

app.get('/api/config', (c) => {
  const url = c.env.SUPABASE_URL?.trim() ?? '';
  const anonKey = c.env.SUPABASE_ANON_KEY?.trim() ?? '';
  const valid =
    Boolean(url && anonKey) &&
    !url.includes('your-project-id') &&
    isSafePublicAnonKey(anonKey);

  return c.json(
    {
      supabaseUrl: valid ? url : '',
      supabaseAnonKey: valid ? anonKey : '',
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
});

app.get('/api/me', requireAuth, (c) => {
  return c.json(
    {
      user: c.get('user'),
      profile: c.get('profile'),
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
});

app.get('/api/health', (c) => {
  return c.json(
    {
      status: 'ok',
      service: 'nextrate-worker',
      version: '2.0.0',
      timestamp: Date.now(),
      features: {
        groqConfigured: Boolean(c.env.GROQ_API_KEY?.trim()),
        supabaseConfigured: Boolean(
          c.env.SUPABASE_URL?.trim() && c.env.SUPABASE_ANON_KEY?.trim(),
        ),
        razorpayConfigured: Boolean(
          c.env.RAZORPAY_KEY_ID?.trim() && c.env.RAZORPAY_KEY_SECRET?.trim(),
        ),
      },
      models: {
        deep: c.env.GROQ_DEEP_MODEL,
        fast: c.env.GROQ_FAST_MODEL,
        fallback: c.env.GROQ_FALLBACK_MODEL,
      },
    },
    200,
    {
      'Cache-Control': 'no-store',
    },
  );
});

app.route('/api/market', marketRoutes);
app.route('/api/ai', aiDeskRoutes);
app.route('/api/ai', aiChatRoutes);
app.route('/api/billing', billingRoutes);

app.notFound((c) => {
  if (!c.req.path.startsWith('/api/') && c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.json({ error: 'Not Found', path: c.req.path }, 404);
});

export default app;
