import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env, HonoVariables } from './types.js';
import { requireAuth } from './middleware/auth.js';
import { rateLimit } from './middleware/rateLimit.js';
import { adminRoutes } from './routes/admin.js';
import { aiChatRoutes } from './routes/aiChat.js';
import { aiDeskRoutes } from './routes/aiDesk.js';
import { billingRoutes } from './routes/billing.js';
import { marketRoutes } from './routes/market.js';
import { strategyExplainRoutes } from './routes/strategyExplain.js';
import { telemetryRoutes } from './routes/telemetry.js';
import { runCloudAlertCron } from './services/alertCron.js';
import { persistErrorLog } from './services/errorLogger.js';

const app = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

const BOOT_TIME = Date.now();

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://www.googletagmanager.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.razorpay.com https:",
  "connect-src 'self' https://data-api.binance.vision wss://data-stream.binance.vision:443 wss://data-stream.binance.vision wss://ws-feed.exchange.coinbase.com https://cdn.jsdelivr.net https://latest.currency-api.pages.dev https://*.supabase.co wss://*.supabase.co https://accounts.google.com https://api.razorpay.com https://lumberjack.razorpay.com https://lumberjack-cx.razorpay.com https://checkout.razorpay.com https://*.ingest.sentry.io https://www.googletagmanager.com https://www.google-analytics.com https://analytics.google.com https://*.google-analytics.com https://*.analytics.google.com https://cloudflareinsights.com",
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://www.googletagmanager.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://*.supabase.co https://api.razorpay.com https://checkout.razorpay.com",
].join('; ');

// Security headers across all responses
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (c.req.path.startsWith('/api/')) {
    c.header('X-Robots-Tag', 'noindex, nofollow');
  }
});

// Edge rate limiting on sensitive API routes
app.use(
  '/api/ai/*',
  rateLimit({ bucket: 'ai', maxRequests: 10, windowSeconds: 60 }),
);
app.use(
  '/api/billing/create-order',
  rateLimit({ bucket: 'billing_order', maxRequests: 5, windowSeconds: 60 }),
);
app.use(
  '/api/billing/verify',
  rateLimit({ bucket: 'billing_verify', maxRequests: 5, windowSeconds: 60 }),
);
app.use(
  '/api/billing/webhook',
  rateLimit({ bucket: 'billing_webhook', maxRequests: 30, windowSeconds: 60 }),
);
app.use(
  '/api/telemetry/error',
  rateLimit({ bucket: 'telemetry', maxRequests: 15, windowSeconds: 60 }),
);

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

// Global error handler — logs sanitized exception without leaking internals
app.onError((err, c) => {
  c.executionCtx.waitUntil(
    persistErrorLog(c.env, {
      source: 'worker',
      route: c.req.path,
      appVersion: '2.0.0',
      message: err.message || 'Unhandled Worker exception',
      stack: err.stack,
    }),
  );
  return c.json(
    { error: 'Internal server error', code: 'INTERNAL_ERROR' },
    500,
  );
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
      environment: c.env.ENVIRONMENT || 'production',
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
});

app.get('/api/auth/me', requireAuth, (c) => {
  return c.json(
    {
      user: c.get('user'),
      profile: c.get('profile'),
      isAdmin: c.get('isAdmin'),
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
      isAdmin: c.get('isAdmin'),
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
});

interface DependencyCheck {
  ok: boolean;
  latencyMs: number;
  status?: number;
}

async function probeEndpoint(
  url: string,
  headers?: Record<string, string>,
): Promise<DependencyCheck> {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(2500),
    });
    return {
      ok: res.ok,
      latencyMs: Date.now() - start,
      status: res.status,
    };
  } catch {
    return {
      ok: false,
      latencyMs: Date.now() - start,
    };
  }
}

app.get('/api/health', async (c) => {
  const supabaseConfigured = Boolean(
    c.env.SUPABASE_URL?.trim() && c.env.SUPABASE_ANON_KEY?.trim(),
  );

  const [binanceCheck, fiatCheck, supabaseCheck] = await Promise.all([
    probeEndpoint('https://data-api.binance.vision/api/v3/ping'),
    probeEndpoint(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
    ),
    supabaseConfigured
      ? probeEndpoint(`${c.env.SUPABASE_URL!.trim()}/auth/v1/health`, {
          apikey: c.env.SUPABASE_ANON_KEY!.trim(),
        })
      : Promise.resolve<DependencyCheck>({ ok: true, latencyMs: 0 }),
  ]);

  const criticalOk =
    (binanceCheck.ok || fiatCheck.ok) &&
    (!supabaseConfigured || supabaseCheck.ok);

  return c.json(
    {
      status: criticalOk ? 'ok' : 'degraded',
      service: 'nextrate-worker',
      version: '2.0.0',
      environment: c.env.ENVIRONMENT || 'production',
      uptimeMs: Date.now() - BOOT_TIME,
      timestamp: Date.now(),
      features: {
        groqConfigured: Boolean(c.env.GROQ_API_KEY?.trim()),
        adminConfigured: Boolean(
          (c.env.ADMIN_EMAILS || c.env.ADMIN_EMAIL || '').trim(),
        ),
        supabaseConfigured,
        razorpayConfigured: Boolean(
          c.env.RAZORPAY_KEY_ID?.trim() && c.env.RAZORPAY_KEY_SECRET?.trim(),
        ),
        sentryConfigured: Boolean(c.env.SENTRY_DSN?.trim()),
      },
      dependencies: {
        binanceVision: binanceCheck,
        fiatCdn: fiatCheck,
        supabase: supabaseConfigured
          ? supabaseCheck
          : { ok: true, latencyMs: 0, configured: false },
      },
      models: {
        deep: c.env.GROQ_DEEP_MODEL,
        fast: c.env.GROQ_FAST_MODEL,
        fallback: c.env.GROQ_FALLBACK_MODEL,
      },
    },
    criticalOk ? 200 : 503,
    {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  );
});

app.route('/api', adminRoutes);
app.route('/api/market', marketRoutes);
app.route('/api/ai', aiDeskRoutes);
app.route('/api/ai', aiChatRoutes);
app.route('/api/ai', strategyExplainRoutes);
app.route('/api/billing', billingRoutes);
app.route('/api/telemetry', telemetryRoutes);

app.get('/llms.txt', async (c) => {
  if (c.env.ASSETS) {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    if (res.ok) {
      const headers = new Headers(res.headers);
      applyBaseSecurityHeaders(headers);
      headers.set('Content-Type', 'text/markdown; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=3600');
      return new Response(res.body, { status: 200, headers });
    }
  }
  return c.text('Not Found', 404);
});

const KNOWN_SPA_ROUTES = new Set([
  '/',
  '/converter',
  '/convert',
  '/markets',
  '/chart',
  '/chart-ai',
  '/playbook',
  '/watchlist',
  '/portfolio',
  '/admin',
  '/settings',
  '/privacy',
  '/terms',
]);

const NOINDEX_SPA_ROUTES = new Set([
  '/watchlist',
  '/portfolio',
  '/admin',
  '/settings',
]);

function applyBaseSecurityHeaders(headers: Headers): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

app.notFound(async (c) => {
  if (!c.req.path.startsWith('/api/') && c.env.ASSETS) {
    const normalizedPath = c.req.path.toLowerCase().replace(/\/+$/, '') || '/';
    const directRes = await c.env.ASSETS.fetch(c.req.raw);

    if (directRes.status !== 404) {
      const headers = new Headers(directRes.headers);
      applyBaseSecurityHeaders(headers);
      const contentType = headers.get('Content-Type') ?? '';
      if (contentType.includes('text/html') || normalizedPath === '/') {
        headers.set('Content-Security-Policy', CSP_POLICY);
      }
      if (normalizedPath === '/robots.txt') {
        headers.set('Content-Type', 'text/plain; charset=utf-8');
        headers.set('Cache-Control', 'public, max-age=3600');
      } else if (normalizedPath === '/llms.txt') {
        headers.set('Content-Type', 'text/markdown; charset=utf-8');
        headers.set('Cache-Control', 'public, max-age=3600');
      } else if (normalizedPath === '/sitemap.xml') {
        headers.set('Content-Type', 'application/xml; charset=utf-8');
        headers.set('Cache-Control', 'public, max-age=3600');
      } else if (normalizedPath.startsWith('/assets/')) {
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (
        normalizedPath === '/' ||
        normalizedPath === '/index.html' ||
        normalizedPath === '/manifest.webmanifest' ||
        normalizedPath === '/sw.js' ||
        normalizedPath === '/registerSW.js'
      ) {
        headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      return new Response(directRes.body, {
        status: directRes.status,
        statusText: directRes.statusText,
        headers,
      });
    }

    // Asset not found: serve SPA shell with HTTP 200 for known routes, or HTTP 404 for unknown URLs
    if (c.req.method === 'GET' || c.req.method === 'HEAD') {
      const indexUrl = new URL('/index.html', c.req.url);
      const indexRes = await c.env.ASSETS.fetch(
        new Request(indexUrl.toString(), {
          method: c.req.method,
          headers: c.req.raw.headers,
        }),
      );
      if (indexRes.ok) {
        const headers = new Headers(indexRes.headers);
        applyBaseSecurityHeaders(headers);
        headers.set('Content-Security-Policy', CSP_POLICY);
        headers.set('Content-Type', 'text/html; charset=utf-8');
        headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');

        const isKnown = KNOWN_SPA_ROUTES.has(normalizedPath);
        if (!isKnown) {
          headers.set('X-Robots-Tag', 'noindex, nofollow');
        } else if (NOINDEX_SPA_ROUTES.has(normalizedPath)) {
          headers.set('X-Robots-Tag', 'noindex, follow');
        }

        return new Response(c.req.method === 'HEAD' ? null : indexRes.body, {
          status: isKnown ? 200 : 404,
          statusText: isKnown ? 'OK' : 'Not Found',
          headers,
        });
      }
    }
  }
  return c.json({ error: 'Not Found', path: c.req.path }, 404);
});

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(runCloudAlertCron(env));
  },
};
