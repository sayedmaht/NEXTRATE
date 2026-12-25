import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import {
  DEFAULT_CRYPTO_PAIRS,
  type PriceAlert,
  type SavedReportRow,
  type Ticker,
  type UserProfile,
  type WatchlistItem,
} from '@nextrate/shared';
import {
  Bell,
  Bookmark,
  FileText,
  Loader2,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';

interface WatchlistPageProps {
  isSignedIn: boolean;
  profile: UserProfile | null;
  tickers: Record<string, Ticker>;
  watchlist: WatchlistItem[];
  alerts: PriceAlert[];
  savedReports: SavedReportRow[];
  onRequireAuth: (reason: string) => void;
  onSelectPairForChart: (symbol: string) => void;
  onRemoveWatchlist: (item: WatchlistItem) => void;
  onCreateAlert: (params: {
    symbol: string;
    targetPrice: number;
    direction: 'above' | 'below';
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
});

export function WatchlistPage({
  isSignedIn,
  profile,
  tickers,
  watchlist,
  alerts,
  savedReports,
  onRequireAuth,
  onSelectPairForChart,
  onRemoveWatchlist,
  onCreateAlert,
  onDeleteAlert,
  onDeleteReport,
}: WatchlistPageProps) {
  const [alertSymbol, setAlertSymbol] = useState('BTCUSDT');
  const [alertPrice, setAlertPrice] = useState('');
  const [alertDirection, setAlertDirection] = useState<'above' | 'below'>(
    'above',
  );
  const [alertError, setAlertError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isSignedIn) {
    return (
      <div className="neu-card-lg mx-auto max-w-lg bg-[#FFF8E7] p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-[#1A1A1A] bg-[#FACC15] text-[#1A1A1A] shadow-[3px_3px_0_#1A1A1A]">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold uppercase text-[#1A1A1A]">
          Cloud Watchlist, Alerts & AI Reports
        </h2>
        <p className="mt-2 text-xs font-medium leading-relaxed text-[#52525B]">
          Guest mode gives you full live conversion, Pro Charts, Quant
          Telemetry, and Quick AI Scans. Sign in to sync your personal
          Watchlist, Price Alerts, and Saved 4-Agent AI Reports across devices.
        </p>
        <button
          type="button"
          onClick={() =>
            onRequireAuth('Sign in to sync Watchlists, Alerts & Reports.')
          }
          className="neu-btn mt-5 bg-[#3B82F6] px-5 py-2.5 text-xs font-bold uppercase text-white"
        >
          Sign In / Create Free Account
        </button>
      </div>
    );
  }

  const handleAlertSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = PriceAlertFormSchema.safeParse({
      symbol: alertSymbol,
      direction: alertDirection,
      targetPrice: alertPrice,
    });
    if (!parsed.success) {
      setAlertError(
        parsed.error.issues[0]?.message ?? 'Target price must be greater than 0',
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
      });
      setAlertPrice('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="neu-card p-5 lg:col-span-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-[#CA8A04]" />
            <h3 className="font-display text-base font-bold uppercase text-[#1A1A1A]">
              Cloud Watchlist
            </h3>
          </div>
          {profile?.is_admin && (
            <span className="border-2 border-[#1A1A1A] bg-[#84CC16] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
              ADMIN UNLIMITED
            </span>
          )}
        </div>

        {watchlist.length === 0 ? (
          <p className="mt-4 border-2 border-dashed border-[#1A1A1A] bg-[#FFF8E7] p-4 text-xs font-medium text-[#52525B]">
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
                  className="flex items-center justify-between border-2 border-[#1A1A1A] bg-[#FFF8E7] px-3.5 py-3 shadow-[2px_2px_0_#1A1A1A]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPairForChart(item.symbol)}
                    className="text-left"
                  >
                    <div className="text-sm font-bold text-[#1A1A1A]">
                      {item.symbol}
                    </div>
                    <div className="text-[11px] font-bold text-[#3B82F6]">
                      Open Chart & AI →
                    </div>
                  </button>

                  <div className="flex items-center gap-3">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-bold text-[#1A1A1A]">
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

      <div className="neu-card p-5 lg:col-span-6">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#3B82F6]" />
          <h3 className="font-display text-base font-bold uppercase text-[#1A1A1A]">
            Live Price Alerts
          </h3>
        </div>

        <form onSubmit={handleAlertSubmit} noValidate className="mt-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <select
              value={alertSymbol}
              onChange={(e) => setAlertSymbol(e.target.value)}
              className="neu-input px-2.5 py-2 text-xs font-bold"
            >
              {DEFAULT_CRYPTO_PAIRS.map((p) => (
                <option key={p.symbol} value={p.symbol}>
                  {p.symbol}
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

            <button
              type="submit"
              disabled={submitting}
              className="neu-btn inline-flex items-center justify-center gap-1 bg-[#3B82F6] px-3 py-2 text-xs font-bold uppercase text-white disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Set Alert</span>
            </button>
          </div>
          {alertError && (
            <p className="mt-1.5 text-[11px] font-bold text-[#DC2626]">
              {alertError}
            </p>
          )}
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
                className={`flex items-center justify-between border-2 border-[#1A1A1A] px-3.5 py-2.5 text-xs shadow-[2px_2px_0_#1A1A1A] ${
                  triggered ? 'bg-[#DCFCE7]' : 'bg-[#FFFFFF]'
                }`}
              >
                <div className="font-bold tabular-nums">
                  <span className="text-[#1A1A1A]">{a.symbol}</span>{' '}
                  <span className="text-[#52525B]">{a.direction}</span>{' '}
                  <span className="text-[#2563EB]">
                    ${a.target_price.toLocaleString()}
                  </span>
                  {triggered && (
                    <span className="ml-2 border border-[#1A1A1A] bg-[#84CC16] px-1.5 py-0.5 text-[10px] font-bold text-[#1A1A1A]">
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
          <h3 className="font-display text-base font-bold uppercase text-[#1A1A1A]">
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
                className="flex items-start justify-between gap-2 border-2 border-[#1A1A1A] bg-[#FFF8E7] p-3.5 shadow-[3px_3px_0_#1A1A1A]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-[#1A1A1A]">
                      {r.symbol} ({r.timeframe})
                    </span>
                    <span className="border border-[#1A1A1A] bg-[#FACC15] px-2 py-0.5 text-[10px] text-[#1A1A1A]">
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
