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

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-id'),
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export async function fetchUserProfile(
  userId: string,
): Promise<UserProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  const parsed = UserProfileSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function fetchWatchlist(userId: string): Promise<WatchlistItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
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
  if (!supabase) return null;
  const { data, error } = await supabase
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
  if (!supabase) return false;
  const { error } = await supabase.from('watchlists').delete().eq('id', id);
  return !error;
}

export async function fetchPriceAlerts(userId: string): Promise<PriceAlert[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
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
  if (!supabase) return null;
  const { data, error } = await supabase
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
  if (!supabase) return false;
  const { error } = await supabase.from('price_alerts').delete().eq('id', id);
  return !error;
}

export async function fetchSavedReports(
  userId: string,
): Promise<SavedReportRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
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

export async function saveDeskReportToCloud(
  userId: string,
  report: DeskReport,
): Promise<SavedReportRow | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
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
