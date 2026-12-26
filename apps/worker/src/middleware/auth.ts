import { createMiddleware } from 'hono/factory';
import {
  FREE_DAILY_QUICK_SCANS,
  FREE_DAILY_STRATEGY_EXPLAINS,
  GUEST_DAILY_QUICK_SCANS,
  UserProfileSchema,
  type UserProfile,
} from '@nextrate/shared';
import type { AuthUser, Env, HonoVariables } from '../types.js';

function supabaseHeaders(serviceKey: string): Record<string, string> {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
}

export function isEmailInAdminList(
  email: string | null | undefined,
  adminEmailsEnv: string | undefined,
): boolean {
  if (!email || !adminEmailsEnv) return false;
  const target = email.trim().toLowerCase();
  const cleaned = adminEmailsEnv.replace(/^['"]+|['"]+$/g, '');
  const list = cleaned
    .split(/[,;\s]+/)
    .map((s) => s.replace(/^['"]+|['"]+$/g, '').trim().toLowerCase())
    .filter(Boolean);
  return list.includes(target);
}

function resolveAdminEmailsEnv(env: Env): string {
  return [env.ADMIN_EMAILS, env.ADMIN_EMAIL].filter(Boolean).join(',');
}

export function isProOrAdmin(profile: UserProfile | null): boolean {
  if (!profile) return false;
  if (profile.is_admin) return true;
  if (profile.plan !== 'pro') return false;
  if (!profile.pro_expires_at) return true;
  return new Date(profile.pro_expires_at).getTime() > Date.now();
}

async function fetchUserFromJwt(
  env: Env,
  token: string,
): Promise<AuthUser | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;

  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { id?: string; email?: string | null };
  if (!data.id) return null;
  return { id: data.id, email: data.email ?? null };
}

export async function fetchOrCreateProfile(
  env: Env,
  user: AuthUser,
): Promise<UserProfile | null> {
  const matchedAdminEmail = isEmailInAdminList(
    user.email,
    resolveAdminEmailsEnv(env),
  );
  const fallbackAdminProfile: UserProfile | null = matchedAdminEmail
    ? {
        id: user.id,
        email: user.email,
        plan: 'pro',
        is_admin: true,
        pro_expires_at: null,
        daily_ai_scans: 0,
        last_scan_date: null,
      }
    : null;

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return fallbackAdminProfile;
  }

  const baseUrl = `${env.SUPABASE_URL}/rest/v1/profiles`;
  const headers = supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY);

  const getRes = await fetch(
    `${baseUrl}?id=eq.${encodeURIComponent(user.id)}&select=*`,
    { headers },
  );

  if (getRes.ok) {
    const rows = (await getRes.json()) as unknown[];
    if (rows.length > 0) {
      const parsed = UserProfileSchema.safeParse(rows[0]);
      if (parsed.success) {
        let profile = parsed.data;
        if (matchedAdminEmail && (!profile.is_admin || profile.plan !== 'pro')) {
          const patchRes = await fetch(
            `${baseUrl}?id=eq.${encodeURIComponent(user.id)}&select=*`,
            {
              method: 'PATCH',
              headers: { ...headers, Prefer: 'return=representation' },
              body: JSON.stringify({ is_admin: true, plan: 'pro' }),
            },
          );
          if (patchRes.ok) {
            const patchedRows = (await patchRes.json()) as unknown[];
            const reparsed = UserProfileSchema.safeParse(patchedRows[0]);
            if (reparsed.success) profile = reparsed.data;
          } else {
            profile = { ...profile, is_admin: true, plan: 'pro' };
          }
        }
        return profile;
      }
    }
  }

  const insertRes = await fetch(`${baseUrl}?select=*`, {
    method: 'POST',
    headers: {
      ...headers,
      Prefer: 'return=representation,resolution=merge-duplicates',
    },
    body: JSON.stringify({
      id: user.id,
      email: user.email,
      plan: matchedAdminEmail ? 'pro' : 'free',
      is_admin: matchedAdminEmail,
      daily_ai_scans: 0,
    }),
  });

  if (!insertRes.ok) return fallbackAdminProfile;
  const inserted = (await insertRes.json()) as unknown[];
  if (inserted.length === 0) return fallbackAdminProfile;
  const parsed = UserProfileSchema.safeParse(inserted[0]);
  if (parsed.success) {
    return matchedAdminEmail
      ? { ...parsed.data, is_admin: true, plan: 'pro' }
      : parsed.data;
  }
  return fallbackAdminProfile;
}

export async function consumeQuickScanQuota(
  env: Env,
  profile: UserProfile,
): Promise<{ allowed: boolean; remaining: number }> {
  if (isProOrAdmin(profile)) {
    return { allowed: true, remaining: 9999 };
  }

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const rpcRes = await fetch(
      `${env.SUPABASE_URL}/rest/v1/rpc/consume_ai_scan`,
      {
        method: 'POST',
        headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
        body: JSON.stringify({
          p_user_id: profile.id,
          p_limit: FREE_DAILY_QUICK_SCANS,
        }),
      },
    ).catch(() => null);

    if (rpcRes && rpcRes.ok) {
      const rows = (await rpcRes.json()) as Array<{
        allowed?: boolean;
        remaining?: number;
      }>;
      if (Array.isArray(rows) && rows[0] && typeof rows[0].allowed === 'boolean') {
        return {
          allowed: rows[0].allowed,
          remaining: rows[0].remaining ?? 0,
        };
      }
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const currentScans =
    profile.last_scan_date === today ? profile.daily_ai_scans : 0;

  if (currentScans >= FREE_DAILY_QUICK_SCANS) {
    return { allowed: false, remaining: 0 };
  }

  const nextScans = currentScans + 1;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    await fetch(
      `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(profile.id)}`,
      {
        method: 'PATCH',
        headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
        body: JSON.stringify({
          daily_ai_scans: nextScans,
          last_scan_date: today,
        }),
      },
    );
  }

  return {
    allowed: true,
    remaining: Math.max(0, FREE_DAILY_QUICK_SCANS - nextScans),
  };
}

export async function consumeStrategyExplainQuota(
  env: Env,
  profile: UserProfile,
): Promise<{ allowed: boolean; remaining: number }> {
  if (isProOrAdmin(profile)) {
    return { allowed: true, remaining: 9999 };
  }

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const rpcRes = await fetch(
      `${env.SUPABASE_URL}/rest/v1/rpc/consume_strategy_explain`,
      {
        method: 'POST',
        headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
        body: JSON.stringify({
          p_user_id: profile.id,
          p_limit: FREE_DAILY_STRATEGY_EXPLAINS,
        }),
      },
    ).catch(() => null);

    if (rpcRes && rpcRes.ok) {
      const rows = (await rpcRes.json()) as Array<{
        allowed?: boolean;
        remaining?: number;
      }>;
      if (Array.isArray(rows) && rows[0] && typeof rows[0].allowed === 'boolean') {
        return {
          allowed: rows[0].allowed,
          remaining: rows[0].remaining ?? 0,
        };
      }
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { allowed: true, remaining: 0 };
  }

  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(profile.id)}&select=daily_strategy_explains,last_explain_date`,
    { headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY) },
  );

  let used = 0;
  if (res.ok) {
    const rows = (await res.json()) as Array<{
      daily_strategy_explains?: number;
      last_explain_date?: string | null;
    }>;
    const row = rows[0];
    if (row && row.last_explain_date === today) {
      used = row.daily_strategy_explains ?? 0;
    }
  }

  if (used >= FREE_DAILY_STRATEGY_EXPLAINS) {
    return { allowed: false, remaining: 0 };
  }

  const nextUsed = used + 1;
  await fetch(
    `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(profile.id)}`,
    {
      method: 'PATCH',
      headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
      body: JSON.stringify({
        daily_strategy_explains: nextUsed,
        last_explain_date: today,
      }),
    },
  );

  return {
    allowed: true,
    remaining: Math.max(0, FREE_DAILY_STRATEGY_EXPLAINS - nextUsed),
  };
}

const guestQuotaMemory = new Map<string, { date: string; count: number }>();

export async function consumeGuestIpQuota(
  req: Request,
  bucket: 'quick_scan' | 'strategy_explain',
  dailyLimit: number = bucket === 'quick_scan'
    ? GUEST_DAILY_QUICK_SCANS
    : FREE_DAILY_STRATEGY_EXPLAINS,
): Promise<{ allowed: boolean; remaining: number }> {
  const rawIp =
    req.headers.get('CF-Connecting-IP') ||
    req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const ipKey = rawIp.replace(/[^a-zA-Z0-9:._-]/g, '') || 'unknown';
  const today = new Date().toISOString().slice(0, 10);
  const memKey = `${bucket}:${ipKey}`;

  let used = 0;
  const memEntry = guestQuotaMemory.get(memKey);
  if (memEntry && memEntry.date === today) {
    used = memEntry.count;
  }

  const cache = (caches as unknown as { default?: Cache }).default;
  const cacheUrl = `https://ratelimit.nextrate.internal/guest/${bucket}/${encodeURIComponent(ipKey)}/${today}`;
  const cacheReq = new Request(cacheUrl, { method: 'GET' });

  if (cache && used === 0) {
    try {
      const hit = await cache.match(cacheReq);
      if (hit) {
        const data = (await hit.json()) as { count?: number };
        if (typeof data.count === 'number' && data.count > used) {
          used = data.count;
        }
      }
    } catch {
      // Ignore cache read failures
    }
  }

  if (used >= dailyLimit) {
    guestQuotaMemory.set(memKey, { date: today, count: used });
    return { allowed: false, remaining: 0 };
  }

  const nextUsed = used + 1;
  guestQuotaMemory.set(memKey, { date: today, count: nextUsed });

  if (cache) {
    try {
      await cache.put(
        cacheReq,
        new Response(JSON.stringify({ count: nextUsed }), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=86400',
          },
        }),
      );
    } catch {
      // Ignore cache write failures
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, dailyLimit - nextUsed),
  };
}

export async function elevateProfileToPro(
  env: Env,
  userId: string,
  expiresAtIso: string,
): Promise<boolean> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return false;
  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: supabaseHeaders(env.SUPABASE_SERVICE_ROLE_KEY),
      body: JSON.stringify({
        plan: 'pro',
        pro_expires_at: expiresAtIso,
      }),
    },
  );
  return res.ok;
}

export const optionalAuth = createMiddleware<{
  Bindings: Env;
  Variables: HonoVariables;
}>(async (c, next) => {
  c.set('user', null);
  c.set('profile', null);
  c.set('accessToken', null);
  c.set('isAdmin', false);

  const authHeader = c.req.header('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const user = await fetchUserFromJwt(c.env, token);
      if (user) {
        c.set('user', user);
        c.set('accessToken', token);
        const rawProfile = await fetchOrCreateProfile(c.env, user);
        const admin =
          Boolean(rawProfile?.is_admin) ||
          isEmailInAdminList(user.email, resolveAdminEmailsEnv(c.env));
        const normalizedProfile: UserProfile | null = rawProfile
          ? admin && (!rawProfile.is_admin || rawProfile.plan !== 'pro')
            ? { ...rawProfile, is_admin: true, plan: 'pro' }
            : rawProfile
          : admin
            ? {
                id: user.id,
                email: user.email,
                plan: 'pro',
                is_admin: true,
                pro_expires_at: null,
                daily_ai_scans: 0,
                last_scan_date: null,
              }
            : null;
        c.set('profile', normalizedProfile);
        c.set('isAdmin', admin);
      }
    }
  }

  await next();
});

export const requireAuth = createMiddleware<{
  Bindings: Env;
  Variables: HonoVariables;
}>(async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json(
      { error: 'Authentication required', code: 'UNAUTHORIZED' },
      401,
    );
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return c.json(
      { error: 'Authentication required', code: 'UNAUTHORIZED' },
      401,
    );
  }

  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_ANON_KEY) {
    return c.json(
      {
        error: 'Authentication service is not configured in this environment',
        code: 'AUTH_NOT_CONFIGURED',
      },
      503,
    );
  }

  const user = await fetchUserFromJwt(c.env, token);
  if (!user) {
    return c.json(
      { error: 'Invalid or expired session token', code: 'INVALID_TOKEN' },
      401,
    );
  }

  const rawProfile = await fetchOrCreateProfile(c.env, user);
  const admin =
    Boolean(rawProfile?.is_admin) ||
    isEmailInAdminList(user.email, resolveAdminEmailsEnv(c.env));
  const normalizedProfile: UserProfile | null = rawProfile
    ? admin && (!rawProfile.is_admin || rawProfile.plan !== 'pro')
      ? { ...rawProfile, is_admin: true, plan: 'pro' }
      : rawProfile
    : admin
      ? {
          id: user.id,
          email: user.email,
          plan: 'pro',
          is_admin: true,
          pro_expires_at: null,
          daily_ai_scans: 0,
          last_scan_date: null,
        }
      : null;
  c.set('user', user);
  c.set('profile', normalizedProfile);
  c.set('accessToken', token);
  c.set('isAdmin', admin);
  await next();
});
