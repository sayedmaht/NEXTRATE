import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PortfolioHoldingSchema,
  PriceAlertSchema,
  SavedReportRowSchema,
  UserProfileSchema,
  WatchlistItemSchema,
  isSafePublicHttpsUrl,
  type AlertDeliveryChannel,
  type DeskReport,
  type PortfolioHolding,
  type PriceAlert,
  type SavedReportRow,
  type UserProfile,
  type WatchlistItem,
} from '@nextrate/shared';

const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const envAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

function isValidSupabaseConfig(url: string, key: string): boolean {
  return Boolean(url && key && !url.includes('your-project-id'));
}

let client: SupabaseClient | null = null;
let initPromise: Promise<SupabaseClient | null> | null = null;

async function createSupabaseInstance(
  url: string,
  key: string,
): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url, key, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export function hasOAuthCallbackInUrl(): boolean {
  try {
    const search = window.location.search;
    const hash = window.location.hash;
    return (
      search.includes('code=') ||
      search.includes('error=') ||
      search.includes('error_description=') ||
      hash.includes('access_token=') ||
      hash.includes('refresh_token=') ||
      hash.includes('error=') ||
      hash.includes('error_description=')
    );
  } catch {
    return false;
  }
}

export function extractOAuthErrorFromUrl(): string | null {
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    return (
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error')
    );
  } catch {
    return null;
  }
}

export function cleanOAuthParamsFromUrl(): void {
  try {
    if (!hasOAuthCallbackInUrl()) return;
    const url = new URL(window.location.href);
    for (const key of ['code', 'state', 'error', 'error_code', 'error_description']) {
      url.searchParams.delete(key);
    }
    const cleanHash =
      url.hash.includes('access_token=') ||
      url.hash.includes('refresh_token=') ||
      url.hash.includes('error=')
        ? ''
        : url.hash;
    const cleanUrl = `${url.pathname}${url.search}${cleanHash}`;
    window.history.replaceState({}, '', cleanUrl || '/');
  } catch {
    // Ignore history errors
  }
}

export function hasPotentialSupabaseSession(): boolean {
  try {
    if (hasOAuthCallbackInUrl()) {
      return true;
    }
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (
        k &&
        k.startsWith('sb-') &&
        (k.endsWith('-auth-token') || k.endsWith('-code-verifier'))
      ) {
        return true;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
}

export function getSupabaseClient(): SupabaseClient | null {
  return client;
}

export async function getOrInitSupabaseClient(): Promise<SupabaseClient | null> {
  return client ?? initSupabase();
}

export function isSupabaseConfigured(): boolean {
  return client !== null || isValidSupabaseConfig(envUrl, envAnonKey);
}

export async function initSupabase(): Promise<SupabaseClient | null> {
  if (client) return client;
  if (initPromise) return initPromise;

  if (isValidSupabaseConfig(envUrl, envAnonKey)) {
    initPromise = createSupabaseInstance(envUrl, envAnonKey)
      .then((instance) => {
        client = instance;
        return client;
      })
      .catch(() => null);
    return initPromise;
  }

  const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
  initPromise = fetch(`${apiBase}/api/config`, { cache: 'no-store' })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as {
        supabaseUrl?: string;
        supabaseAnonKey?: string;
      };
      const url = data.supabaseUrl?.trim() ?? '';
      const key = data.supabaseAnonKey?.trim() ?? '';
      if (!isValidSupabaseConfig(url, key)) return null;

      client = await createSupabaseInstance(url, key);
      return client;
    })
    .catch(() => null);

  return initPromise;
}

export async function fetchUserProfile(
  userId: string,
  accessToken?: string | null,
): Promise<UserProfile | null> {
  if (accessToken) {
    const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
    try {
      const res = await fetch(`${apiBase}/api/auth/me`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          user?: { email?: string | null };
          profile?: unknown;
          isAdmin?: boolean;
        };
        const parsed = UserProfileSchema.safeParse(payload.profile);
        if (parsed.success) {
          if (payload.isAdmin && (!parsed.data.is_admin || parsed.data.plan !== 'pro')) {
            return { ...parsed.data, is_admin: true, plan: 'pro' };
          }
          return parsed.data;
        }
        if (payload.isAdmin) {
          return {
            id: userId,
            email: payload.user?.email ?? null,
            plan: 'pro',
            is_admin: true,
            pro_expires_at: null,
            daily_ai_scans: 0,
            last_scan_date: null,
          };
        }
      }
    } catch {
      // Fall back to direct Supabase profile read below
    }
  }

  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      const parsed = UserProfileSchema.safeParse(data);
      if (parsed.success) return parsed.data;
    }
  }

  return null;
}

export async function fetchWatchlist(userId: string): Promise<WatchlistItem[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('watchlists')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error || !data) return [];
  return data
    .map((row) => WatchlistItemSchema.safeParse(row))
    .filter((r): r is { success: true; data: WatchlistItem } => r.success)
    .map((r) => r.data);
}

export async function addToWatchlist(
  userId: string,
  symbol: string,
  assetType: 'crypto' | 'fiat' = 'crypto',
): Promise<WatchlistItem | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('watchlists')
    .insert({
      user_id: userId,
      symbol: symbol.toUpperCase(),
      asset_type: assetType,
      sort_order: 0,
    })
    .select()
    .single();

  if (error || !data) return null;
  const parsed = WatchlistItemSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function removeFromWatchlist(id: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  const { error } = await sb.from('watchlists').delete().eq('id', id);
  return !error;
}

export async function fetchPriceAlerts(userId: string): Promise<PriceAlert[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('price_alerts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error || !data) return [];
  return data
    .map((row) =>
      PriceAlertSchema.safeParse({
        ...row,
        target_price: Number(row.target_price),
      }),
    )
    .filter((r): r is { success: true; data: PriceAlert } => r.success)
    .map((r) => r.data);
}

export async function createPriceAlert(params: {
  userId: string;
  symbol: string;
  targetPrice: number;
  direction: 'above' | 'below';
  deliveryChannel?: AlertDeliveryChannel;
  webhookUrl?: string | null;
  telegramChatId?: string | null;
  cooldownMinutes?: number;
}): Promise<PriceAlert | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  if (
    params.deliveryChannel === 'webhook' &&
    (!params.webhookUrl || !isSafePublicHttpsUrl(params.webhookUrl))
  ) {
    return null;
  }
  const { data, error } = await sb
    .from('price_alerts')
    .insert({
      user_id: params.userId,
      symbol: params.symbol.toUpperCase(),
      target_price: params.targetPrice,
      direction: params.direction,
      delivery_channel: params.deliveryChannel ?? 'in_app',
      webhook_url: params.webhookUrl ?? null,
      telegram_chat_id: params.telegramChatId ?? null,
      cooldown_minutes: params.cooldownMinutes ?? 15,
      is_active: true,
    })
    .select()
    .single();

  if (error || !data) return null;
  const parsed = PriceAlertSchema.safeParse({
    ...data,
    target_price: Number(data.target_price),
  });
  return parsed.success ? parsed.data : null;
}

export async function fetchPortfolioHoldings(
  userId: string,
): Promise<PortfolioHolding[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('portfolio_holdings')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error || !data) return [];
  return data
    .map((row) =>
      PortfolioHoldingSchema.safeParse({
        ...row,
        quantity: Number(row.quantity),
        avg_buy_price_usd: Number(row.avg_buy_price_usd),
      }),
    )
    .filter((r): r is { success: true; data: PortfolioHolding } => r.success)
    .map((r) => r.data);
}

export async function createPortfolioHolding(params: {
  userId: string;
  assetCode: string;
  assetCategory: 'crypto' | 'fiat' | 'metal';
  quantity: number;
  avgBuyPriceUsd: number;
  notes?: string | null;
}): Promise<PortfolioHolding | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('portfolio_holdings')
    .insert({
      user_id: params.userId,
      asset_code: params.assetCode.toUpperCase(),
      asset_category: params.assetCategory,
      quantity: params.quantity,
      avg_buy_price_usd: params.avgBuyPriceUsd,
      notes: params.notes ?? null,
    })
    .select()
    .single();

  if (error || !data) return null;
  const parsed = PortfolioHoldingSchema.safeParse({
    ...data,
    quantity: Number(data.quantity),
    avg_buy_price_usd: Number(data.avg_buy_price_usd),
  });
  return parsed.success ? parsed.data : null;
}

export async function deletePortfolioHolding(id: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  const { error } = await sb
    .from('portfolio_holdings')
    .delete()
    .eq('id', id);
  return !error;
}

export async function deletePriceAlert(id: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  const { error } = await sb.from('price_alerts').delete().eq('id', id);
  return !error;
}

export async function fetchSavedReports(
  userId: string,
): Promise<SavedReportRow[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('saved_reports')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error || !data) return [];
  return data
    .map((row) => SavedReportRowSchema.safeParse(row))
    .filter((r): r is { success: true; data: SavedReportRow } => r.success)
    .map((r) => r.data);
}

export async function deleteSavedReport(id: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  const { error } = await sb.from('saved_reports').delete().eq('id', id);
  return !error;
}

export async function saveDeskReportToCloud(
  userId: string,
  report: DeskReport,
): Promise<SavedReportRow | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('saved_reports')
    .insert({
      user_id: userId,
      symbol: report.symbol,
      timeframe: report.timeframe,
      bias: report.verdict.bias,
      conviction: report.verdict.conviction,
      safety_mode: report.verdict.safetyMode,
      payload: report as unknown as Record<string, unknown>,
    })
    .select()
    .single();

  if (error || !data) return null;
  const parsed = SavedReportRowSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
