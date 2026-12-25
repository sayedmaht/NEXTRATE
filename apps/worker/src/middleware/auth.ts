import { createMiddleware } from 'hono/factory';
import {
  FREE_DAILY_QUICK_SCANS,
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
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;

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
      if (parsed.success) return parsed.data;
    }
  }

  // Fallback insert if trigger hasn't fired yet
  const insertRes = await fetch(`${baseUrl}?select=*`, {
    method: 'POST',
    headers: {
      ...headers,
      Prefer: 'return=representation,resolution=merge-duplicates',
    },
    body: JSON.stringify({
      id: user.id,
      email: user.email,
      plan: 'free',
      is_admin: false,
      daily_ai_scans: 0,
    }),
  });

  if (!insertRes.ok) return null;
  const inserted = (await insertRes.json()) as unknown[];
  if (inserted.length === 0) return null;
  const parsed = UserProfileSchema.safeParse(inserted[0]);
  return parsed.success ? parsed.data : null;
}

export async function consumeQuickScanQuota(
  env: Env,
  profile: UserProfile,
): Promise<{ allowed: boolean; remaining: number }> {
  if (isProOrAdmin(profile)) {
    return { allowed: true, remaining: 9999 };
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

  const authHeader = c.req.header('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const user = await fetchUserFromJwt(c.env, token);
      if (user) {
        c.set('user', user);
        c.set('accessToken', token);
        const profile = await fetchOrCreateProfile(c.env, user);
        c.set('profile', profile);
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

  const profile = await fetchOrCreateProfile(c.env, user);
  c.set('user', user);
  c.set('profile', profile);
  c.set('accessToken', token);
  await next();
});
