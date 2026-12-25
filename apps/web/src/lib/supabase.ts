import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  PriceAlertSchema,
  SavedReportRowSchema,
  UserProfileSchema,
  WatchlistItemSchema,
  type DeskReport,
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

let client: SupabaseClient | null = isValidSupabaseConfig(envUrl, envAnonKey)
  ? createClient(envUrl, envAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

let initPromise: Promise<SupabaseClient | null> | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  return client;
}

export function isSupabaseConfigured(): boolean {
  return client !== null;
}

export async function initSupabase(): Promise<SupabaseClient | null> {
  if (client) return client;
  if (initPromise) return initPromise;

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

      client = createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
      return client;
    })
    .catch(() => null);

  return initPromise;
}

export async function fetchUserProfile(
  userId: string,
  accessToken?: string | null,
): Promise<UserProfile | null> {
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

  if (accessToken) {
    const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
    try {
      const res = await fetch(`${apiBase}/api/me`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const payload = (await res.json()) as { profile?: unknown };
        const parsed = UserProfileSchema.safeParse(payload.profile);
        if (parsed.success) return parsed.data;
      }
    } catch {
      // Ignore fallback fetch errors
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
}): Promise<PriceAlert | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('price_alerts')
    .insert({
      user_id: params.userId,
      symbol: params.symbol.toUpperCase(),
      target_price: params.targetPrice,
      direction: params.direction,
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
