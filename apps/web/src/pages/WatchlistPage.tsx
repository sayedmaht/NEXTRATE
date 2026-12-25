import { useState, type FormEvent } from 'react';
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
  onRemoveWatchlist: (id: string) => void;
  onCreateAlert: (params: {
    symbol: string;
    targetPrice: number;
    direction: 'above' | 'below';
  }) => Promise<void>;
  onDeleteAlert: (id: string) => void;
}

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
}: WatchlistPageProps) {
  const [alertSymbol, setAlertSymbol] = useState('BTCUSDT');
  const [alertPrice, setAlertPrice] = useState('');
  const [alertDirection, setAlertDirection] = useState<'above' | 'below'>(
    'above',
  );
  const [submitting, setSubmitting] = useState(false);

  if (!isSignedIn) {
    return (
      <div className="glass-card mx-auto max-w-lg rounded-3xl p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold text-white">
          Cloud Watchlist, Alerts & AI Reports
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          Guest mode gives you full live conversion, Pro Charts, Quant
          Telemetry, and Quick AI Scans. Sign in to sync your personal
          Watchlist, Price Alerts, and Saved 4-Agent AI Reports across devices.
        </p>
        <button
          type="button"
          onClick={() =>
            onRequireAuth('Sign in to sync Watchlists, Alerts & Reports.')
          }
          className="mt-5 rounded-xl bg-sky-500 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
        >
          Sign In / Create Free Account
        </button>
      </div>
    );
  }

  const handleAlertSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = Number(alertPrice);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    setSubmitting(true);
    try {
      await onCreateAlert({
        symbol: alertSymbol,
        targetPrice: numeric,
        direction: alertDirection,
      });
      setAlertPrice('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Cloud Watchlist */}
      <div className="glass-card rounded-3xl p-5 lg:col-span-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-amber-400" />
            <h3 className="font-display text-base font-bold text-white">
              Cloud Watchlist
            </h3>
          </div>
          {profile?.is_admin && (
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              ADMIN UNLIMITED
            </span>
          )}
        </div>

        {watchlist.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-white/10 p-4 text-xs text-slate-400">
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
                  className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-3"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPairForChart(item.symbol)}
                    className="text-left"
                  >
                    <div className="text-sm font-bold text-white">
                      {item.symbol}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Open Chart & AI →
                    </div>
                  </button>

                  <div className="flex items-center gap-3">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-bold text-white">
                        {tick ? `$${tick.price.toLocaleString()}` : '—'}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {pct >= 0 ? '+' : ''}
                        {pct.toFixed(2)}%
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveWatchlist(item.id)}
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300"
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

      {/* Price Alerts */}
      <div className="glass-card rounded-3xl p-5 lg:col-span-6">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-sky-400" />
          <h3 className="font-display text-base font-bold text-white">
            Live Price Alerts
          </h3>
        </div>

        <form
          onSubmit={handleAlertSubmit}
          className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-4"
        >
          <select
            value={alertSymbol}
            onChange={(e) => setAlertSymbol(e.target.value)}
            className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white"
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
            className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white"
          >
            <option value="above">Crosses Above</option>
            <option value="below">Drops Below</option>
          </select>

          <input
            type="number"
            step="any"
            required
            value={alertPrice}
            onChange={(e) => setAlertPrice(e.target.value)}
            placeholder="Target USD"
            className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white tabular-nums"
          />

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
          >
            <Plus className="h-3.5 w-3.5" />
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
                className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs ${
                  triggered
                    ? 'border-emerald-400/40 bg-emerald-500/10'
                    : 'border-white/[0.07] bg-white/[0.03]'
                }`}
              >
                <div className="tabular-nums">
                  <span className="font-bold text-white">{a.symbol}</span>{' '}
                  <span className="text-slate-400">{a.direction}</span>{' '}
                  <span className="font-semibold text-sky-300">
                    ${a.target_price.toLocaleString()}
                  </span>
                  {triggered && (
                    <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      TARGET HIT
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteAlert(a.id)}
                  className="rounded-lg p-1 text-slate-500 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Saved AI Reports */}
      <div className="glass-card rounded-3xl p-5 lg:col-span-12">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-emerald-400" />
          <h3 className="font-display text-base font-bold text-white">
            Saved AI Market Desk Reports
          </h3>
        </div>

        {savedReports.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            Run an AI Market Desk scan on any pair and click &ldquo;Save Report
            to Cloud&rdquo; to build your thesis archive.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedReports.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">
                    {r.symbol} ({r.timeframe})
                  </span>
                  <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                    {r.bias} • {r.conviction}%
                  </span>
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  {new Date(r.created_at).toLocaleString()}
                  {r.safety_mode ? ' • Safety Mode Triggered' : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
