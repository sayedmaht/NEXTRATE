import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import {
  DEFAULT_CRYPTO_PAIRS,
  isSafePublicHttpsUrl,
  type AlertDeliveryChannel,
  type DynamicTickerItem,
  type PriceAlert,
  type SavedReportRow,
  type Ticker,
  type UserProfile,
  type WatchlistItem,
} from '@nextrate/shared';
import {
  Bell,
  Bookmark,
  Crown,
  FileText,
  Loader2,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import { canUseFeature } from '../lib/entitlements';

interface WatchlistPageProps {
  isSignedIn: boolean;
  profile: UserProfile | null;
  tickers: Record<string, Ticker>;
  cryptoCatalog: DynamicTickerItem[];
  watchlist: WatchlistItem[];
  alerts: PriceAlert[];
  savedReports: SavedReportRow[];
  onRequireAuth: (reason: string) => void;
  onUnlockPro: () => void;
  onSelectPairForChart: (symbol: string) => void;
  onRemoveWatchlist: (item: WatchlistItem) => void;
  onCreateAlert: (params: {
    symbol: string;
    targetPrice: number;
    direction: 'above' | 'below';
    deliveryChannel: AlertDeliveryChannel;
    webhookUrl?: string | null;
    telegramChatId?: string | null;
    cooldownMinutes: number;
  }) => Promise<void>;
  onDeleteAlert: (alert: PriceAlert) => void;
  onDeleteReport: (report: SavedReportRow) => void;
}

const PriceAlertFormSchema = z.object({
  symbol: z.string().min(2),
  direction: z.enum(['above', 'below']),
  targetPrice: z
    .string()
    .trim()
    .refine((v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0;
    }, 'Target price must be greater than 0'),
  deliveryChannel: z.enum(['in_app', 'telegram', 'webhook']),
  webhookUrl: z.string().trim().optional(),
  telegramChatId: z.string().trim().optional(),
});

export function WatchlistPage({
  isSignedIn,
  profile,
  tickers,
  cryptoCatalog,
  watchlist,
  alerts,
  savedReports,
  onRequireAuth,
  onUnlockPro,
  onSelectPairForChart,
  onRemoveWatchlist,
  onCreateAlert,
  onDeleteAlert,
  onDeleteReport,
}: WatchlistPageProps) {
  const cloudAlertGate = canUseFeature(profile, 'cloud_alerts');
  const [alertSymbol, setAlertSymbol] = useState('BTCUSDT');
  const [alertPrice, setAlertPrice] = useState('');
  const [alertDirection, setAlertDirection] = useState<'above' | 'below'>(
    'above',
  );
  const [deliveryChannel, setDeliveryChannel] =
    useState<AlertDeliveryChannel>('in_app');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [cooldownMinutes, setCooldownMinutes] = useState('15');
  const [alertError, setAlertError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isSignedIn) {
    return (
      <div className="neu-card-lg mx-auto max-w-lg bg-[#FFF8E7] p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-[#111111] bg-[#FDE047] text-[#111111] shadow-[3px_3px_0_#111111]">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold uppercase text-[#111111]">
          Cloud Watchlist, Telegram/Webhook Alerts &amp; Reports
        </h2>
        <p className="mt-2 text-xs font-medium leading-relaxed text-[#52525B]">
          Sign in to sync your Watchlist, Always-On Cloud Alerts, and Saved AI
          Market Desk Reports across devices.
        </p>
        <button
          type="button"
          onClick={() =>
            onRequireAuth('Sign in to sync Watchlists, Alerts & Reports.')
          }
          className="neu-btn mt-5 bg-[#0095FF] px-5 py-2.5 text-xs font-bold uppercase text-white"
        >
          Sign In / Create Free Account
        </button>
      </div>
    );
  }

  const handleAlertSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (deliveryChannel !== 'in_app' && !cloudAlertGate.allowed) {
      onUnlockPro();
      return;
    }

    const parsed = PriceAlertFormSchema.safeParse({
      symbol: alertSymbol,
      direction: alertDirection,
      targetPrice: alertPrice,
      deliveryChannel,
      webhookUrl,
      telegramChatId,
    });
    if (!parsed.success) {
      setAlertError(
        parsed.error.issues[0]?.message ?? 'Target price must be greater than 0',
      );
      return;
    }

    if (deliveryChannel === 'telegram' && !telegramChatId.trim()) {
      setAlertError('Enter your Telegram Chat ID');
      return;
    }
    if (
      deliveryChannel === 'webhook' &&
      !isSafePublicHttpsUrl(webhookUrl)
    ) {
      setAlertError(
        'Enter a valid public https:// Webhook URL (local/private IPs are blocked)',
      );
      return;
    }

    setAlertError(null);
    setSubmitting(true);
    try {
      await onCreateAlert({
        symbol: parsed.data.symbol,
        targetPrice: Number(parsed.data.targetPrice),
        direction: parsed.data.direction,
        deliveryChannel,
        telegramChatId:
          deliveryChannel === 'telegram' ? telegramChatId.trim() : null,
        webhookUrl: deliveryChannel === 'webhook' ? webhookUrl.trim() : null,
        cooldownMinutes: Math.max(1, Number(cooldownMinutes) || 15),
      });
      setAlertPrice('');
    } finally {
      setSubmitting(false);
    }
  };

  const symbolChoices =
    cryptoCatalog.length > 0
      ? cryptoCatalog.slice(0, 120).map((c) => c.symbol)
      : DEFAULT_CRYPTO_PAIRS.map((p) => p.symbol);

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="neu-card p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-[#CA8A04]" />
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              Cloud Watchlist
            </h3>
          </div>
          {profile?.is_admin && (
            <span className="border-2 border-[#111111] bg-[#FDE047] px-2 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
              ★ ADMIN
            </span>
          )}
        </div>

        {watchlist.length === 0 ? (
          <p className="mt-4 border-2 border-dashed border-[#111111] bg-[#F7F6F2] p-4 text-xs font-medium text-[#52525B]">
            No pinned pairs yet. Bookmark any pair from the Markets tab.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {watchlist.map((item) => {
              const tick = tickers[item.symbol];
              const pct = tick?.changePercent24h ?? 0;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between border-2 border-[#111111] bg-[#F7F6F2] px-3.5 py-3 shadow-[2px_2px_0_#111111]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPairForChart(item.symbol)}
                    className="text-left"
                  >
                    <div className="text-sm font-bold text-[#111111]">
                      {item.symbol}
                    </div>
                    <div className="text-[11px] font-bold text-[#0095FF]">
                      Open Chart &amp; AI →
                    </div>
                  </button>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-[#111111]">
                        {tick ? `$${tick.price.toLocaleString()}` : '—'}
                      </div>
                      <div
                        className={`text-[11px] font-bold ${
                          pct >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {pct >= 0 ? '+' : ''}
                        {pct.toFixed(2)}%
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveWatchlist(item)}
                      className="neu-btn bg-[#FFE4E6] p-1.5 text-[#BE123C]"
                      aria-label={`Remove ${item.symbol} from watchlist`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PRO FEATURE 6: Always-On Cloud Alerts (Cron + Telegram / Webhook) */}
      <div className="neu-card p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#0095FF]" />
            <h3 className="font-display text-base font-bold uppercase text-[#111111]">
              Always-On Cloud Price Alerts
            </h3>
          </div>
          <span className="border border-[#111111] bg-[#DCFCE7] px-2 py-0.5 font-mono text-[10px] font-bold text-[#15803D]">
            2-MIN CRON ACTIVE
          </span>
        </div>

        <form onSubmit={handleAlertSubmit} noValidate className="mt-4 space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <select
              value={alertSymbol}
              onChange={(e) => setAlertSymbol(e.target.value)}
              className="neu-input px-2.5 py-2 text-xs font-bold"
            >
              {symbolChoices.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>

            <select
              value={alertDirection}
              onChange={(e) =>
                setAlertDirection(e.target.value as 'above' | 'below')
              }
              className="neu-input px-2.5 py-2 text-xs font-bold"
            >
              <option value="above">Crosses Above</option>
              <option value="below">Drops Below</option>
            </select>

            <input
              type="number"
              step="any"
              value={alertPrice}
              onChange={(e) => {
                setAlertPrice(e.target.value);
                setAlertError(null);
              }}
              placeholder="Target USD"
              className={`neu-input px-3 py-2 text-xs font-bold tabular-nums ${
                alertError ? 'border-[#DC2626]' : ''
              }`}
            />

            <select
              value={deliveryChannel}
              onChange={(e) => {
                const next = e.target.value as AlertDeliveryChannel;
                if (next !== 'in_app' && !cloudAlertGate.allowed) {
                  onUnlockPro();
                  return;
                }
                setDeliveryChannel(next);
              }}
              className="neu-input px-2.5 py-2 text-xs font-bold"
            >
              <option value="in_app">In-App</option>
              <option value="telegram">Telegram Bot (Pro)</option>
              <option value="webhook">Webhook / Discord (Pro)</option>
            </select>
          </div>

          {deliveryChannel === 'telegram' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
                placeholder="Telegram Chat ID (e.g. 123456789)"
                className="neu-input px-3 py-2 text-xs font-bold sm:col-span-2"
              />
              <select
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(e.target.value)}
                className="neu-input px-2.5 py-2 text-xs font-bold"
              >
                <option value="5">Cooldown: 5m</option>
                <option value="15">Cooldown: 15m</option>
                <option value="60">Cooldown: 60m</option>
              </select>
            </div>
          )}

          {deliveryChannel === 'webhook' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="neu-input px-3 py-2 text-xs font-bold sm:col-span-2"
              />
              <select
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(e.target.value)}
                className="neu-input px-2.5 py-2 text-xs font-bold"
              >
                <option value="5">Cooldown: 5m</option>
                <option value="15">Cooldown: 15m</option>
                <option value="60">Cooldown: 60m</option>
              </select>
            </div>
          )}

          {alertError && (
            <p className="text-[11px] font-bold text-[#DC2626]">{alertError}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="neu-btn inline-flex items-center justify-center gap-1.5 bg-[#0095FF] px-4 py-2 text-xs font-bold uppercase text-white disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : !cloudAlertGate.allowed && alerts.length >= 2 ? (
              <Crown className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>Set Alert</span>
          </button>
        </form>

        <div className="mt-4 space-y-2">
          {alerts.map((a) => {
            const live = tickers[a.symbol]?.price;
            const triggered =
              live !== undefined &&
              ((a.direction === 'above' && live >= a.target_price) ||
                (a.direction === 'below' && live <= a.target_price));

            return (
              <div
                key={a.id}
                className={`flex items-center justify-between border-2 border-[#111111] px-3.5 py-2.5 text-xs shadow-[2px_2px_0_#111111] ${
                  triggered ? 'bg-[#DCFCE7]' : 'bg-[#FFFFFF]'
                }`}
              >
                <div className="font-bold tabular-nums">
                  <span className="text-[#111111]">{a.symbol}</span>{' '}
                  <span className="text-[#52525B]">{a.direction}</span>{' '}
                  <span className="text-[#0095FF]">
                    ${a.target_price.toLocaleString()}
                  </span>
                  <span className="ml-2 border border-[#111111] bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[#111111]">
                    {a.delivery_channel}
                  </span>
                  {triggered && (
                    <span className="ml-2 border border-[#111111] bg-[#84CC16] px-1.5 py-0.5 text-[10px] font-bold text-[#111111]">
                      TARGET HIT
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteAlert(a)}
                  className="p-1 text-[#BE123C] hover:underline"
                  aria-label="Delete price alert"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="neu-card p-5 lg:col-span-12">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#16A34A]" />
          <h3 className="font-display text-base font-bold uppercase text-[#111111]">
            Saved AI Market Desk Reports
          </h3>
        </div>

        {savedReports.length === 0 ? (
          <p className="mt-3 text-xs font-medium text-[#52525B]">
            Run an AI Market Desk scan on any pair and click &ldquo;Save Report
            to Cloud&rdquo; to build your thesis archive.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedReports.map((r) => (
              <div
                key={r.id}
                className="flex items-start justify-between gap-2 border-2 border-[#111111] bg-[#F7F6F2] p-3.5 shadow-[3px_3px_0_#111111]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-[#111111]">
                      {r.symbol} ({r.timeframe})
                    </span>
                    <span className="border border-[#111111] bg-[#FDE047] px-2 py-0.5 text-[10px] text-[#111111]">
                      {r.bias} • {r.conviction}%
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] font-medium text-[#52525B]">
                    {new Date(r.created_at).toLocaleString()}
                    {r.safety_mode ? ' • Safety Mode Triggered' : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteReport(r)}
                  className="p-1 text-[#BE123C] hover:underline"
                  aria-label="Delete saved report"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
