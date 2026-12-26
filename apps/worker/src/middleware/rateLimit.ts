import { createMiddleware } from 'hono/factory';
import type { Env, HonoVariables } from '../types.js';

interface RateLimitBucket {
  resetAt: number;
  count: number;
}

const memoryWindows = new Map<string, RateLimitBucket>();

function extractClientIp(req: Request): string {
  const raw =
    req.headers.get('CF-Connecting-IP') ||
    req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  return raw.replace(/[^a-zA-Z0-9:._-]/g, '') || 'unknown';
}

export function rateLimit(options: {
  bucket: string;
  maxRequests: number;
  windowSeconds: number;
}) {
  return createMiddleware<{
    Bindings: Env;
    Variables: HonoVariables;
  }>(async (c, next) => {
    const ip = extractClientIp(c.req.raw);
    const now = Date.now();
    const windowMs = options.windowSeconds * 1000;
    const windowSlice = Math.floor(now / windowMs);
    const memKey = `${options.bucket}:${ip}:${windowSlice}`;

    let entry = memoryWindows.get(memKey);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: (windowSlice + 1) * windowMs };
    }

    const cache = (caches as unknown as { default?: Cache }).default;
    const cacheUrl = `https://ratelimit.nextrate.internal/rl/${encodeURIComponent(options.bucket)}/${encodeURIComponent(ip)}/${windowSlice}`;
    const cacheReq = new Request(cacheUrl, { method: 'GET' });

    if (cache && entry.count === 0) {
      try {
        const hit = await cache.match(cacheReq);
        if (hit) {
          const cached = (await hit.json()) as { count?: number };
          if (typeof cached.count === 'number' && cached.count > entry.count) {
            entry.count = cached.count;
          }
        }
      } catch {
        // Ignore cache read failures
      }
    }

    if (entry.count >= options.maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      c.header('Retry-After', String(retryAfter));
      return c.json(
        {
          error: 'Too many requests. Please slow down and try again shortly.',
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: retryAfter,
        },
        429,
      );
    }

    entry.count += 1;
    memoryWindows.set(memKey, entry);

    if (memoryWindows.size > 1000) {
      for (const [k, v] of memoryWindows) {
        if (v.resetAt <= now) memoryWindows.delete(k);
      }
    }

    if (cache) {
      const ttl = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      c.executionCtx.waitUntil(
        cache
          .put(
            cacheReq,
            new Response(JSON.stringify({ count: entry.count }), {
              headers: {
                'Content-Type': 'application/json',
                'Cache-Control': `public, max-age=${ttl}`,
              },
            }),
          )
          .catch(() => null),
      );
    }

    await next();
  });
}
