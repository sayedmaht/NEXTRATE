import {
  DEFAULT_FEATURE_FLAGS,
  FeatureFlagsSchema,
  type FeatureFlagKey,
  type FeatureFlags,
} from '@nextrate/shared';
import type { Env } from '../types.js';

const FLAGS_CACHE_URL = 'https://cache.nextrate.internal/v2/feature-flags';

interface FeatureFlagRow {
  key: string;
  enabled: boolean;
}

export async function getRuntimeFlags(env: Env): Promise<FeatureFlags> {
  const cache = (caches as unknown as { default?: Cache }).default;
  const cacheReq = new Request(FLAGS_CACHE_URL, { method: 'GET' });

  if (cache) {
    const cached = await cache.match(cacheReq);
    if (cached) {
      const parsed = FeatureFlagsSchema.safeParse(
        await cached.json().catch(() => null),
      );
      if (parsed.success) return parsed.data;
    }
  }

  const merged: Record<string, boolean> = { ...DEFAULT_FEATURE_FLAGS };

  if (env.SUPABASE_URL && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY)) {
    const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY!;
    try {
      const res = await fetch(
        `${env.SUPABASE_URL}/rest/v1/feature_flags?select=key,enabled`,
        {
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
          },
          signal: AbortSignal.timeout(2500),
        },
      );
      if (res.ok) {
        const rows = (await res.json()) as FeatureFlagRow[];
        for (const row of rows) {
          if (row.key in merged) {
            merged[row.key] = Boolean(row.enabled);
          }
        }
      }
    } catch {
      // Fall back to defaults on transient Supabase delay
    }
  }

  const flags = FeatureFlagsSchema.parse(merged);

  if (cache) {
    await cache.put(
      cacheReq,
      new Response(JSON.stringify(flags), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=30',
        },
      }),
    );
  }

  return flags;
}

export async function setRuntimeFlag(
  env: Env,
  flagKey: FeatureFlagKey,
  enabled: boolean,
): Promise<FeatureFlags> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/feature_flags?on_conflict=key`,
    {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: flagKey,
        enabled,
        updated_at: new Date().toISOString(),
      }),
    },
  );

  if (!res.ok) {
    throw new Error(`FLAG_UPDATE_FAILED_${res.status}`);
  }

  const cache = (caches as unknown as { default?: Cache }).default;
  if (cache) {
    await cache.delete(new Request(FLAGS_CACHE_URL, { method: 'GET' }));
  }

  return getRuntimeFlags(env);
}
