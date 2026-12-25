import { useState } from 'react';
import {
  DEFAULT_CRYPTO_PAIRS,
  type Ticker,
  type WatchlistItem,
} from '@nextrate/shared';
import { Bookmark, CandlestickChart, Search } from 'lucide-react';

interface MarketsPageProps {
  tickers: Record<string, Ticker>;
  activeSymbol: string;
  watchlist: WatchlistItem[];
  onSelectPairForChart: (symbol: string) => void;
  onToggleWatchlist: (symbol: string) => void;
}

export function MarketsPage({
  tickers,
  activeSymbol,
  watchlist,
  onSelectPairForChart,
  onToggleWatchlist,
}: MarketsPageProps) {
  const [query, setQuery] = useState('');

  const filtered = DEFAULT_CRYPTO_PAIRS.filter((pair) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      pair.symbol.toLowerCase().includes(q) ||
      pair.name.toLowerCase().includes(q) ||
      pair.base.toLowerCase().includes(q)
    );
  });

  const watchedSymbols = new Set(watchlist.map((w) => w.symbol));

  return (
    <div className="glass-card rounded-3xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-emerald-400">
            Real-Time Streaming Feed
          </span>
          <h2 className="font-display text-xl font-bold text-white">
            Live Crypto Markets
          </h2>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter BTC, SOL, ETH…"
            className="w-full rounded-xl border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {filtered.map((pair) => {
          const tick = tickers[pair.symbol];
          const pct = tick?.changePercent24h ?? 0;
          const up = pct >= 0;
          const isSelected = activeSymbol === pair.symbol;
          const isWatched = watchedSymbols.has(pair.symbol);

          return (
            <div
              key={pair.symbol}
              className={`rounded-2xl border p-4 transition ${
                isSelected
                  ? 'border-sky-400/40 bg-sky-500/[0.07]'
                  : 'border-white/[0.07] bg-white/[0.03] hover:border-white/15'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-base font-bold text-white">
                      {pair.base}
                    </span>
                    <span className="text-xs text-slate-400">/ {pair.quote}</span>
                    {tick && (
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
                        {tick.source}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">{pair.name}</p>
                </div>

                <div className="text-right tabular-nums">
                  <div className="text-base font-bold text-white">
                    {tick
                      ? `$${tick.price.toLocaleString('en-US', {
                          minimumFractionDigits: pair.decimals,
                          maximumFractionDigits: pair.decimals,
                        })}`
                      : 'Connecting…'}
                  </div>
                  <div
                    className={`mt-0.5 inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                      up
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {up ? '+' : ''}
                    {pct.toFixed(2)}%
                  </div>
                </div>
              </div>

              {tick && (
                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>L ${tick.low24h.toLocaleString()}</span>
                  <span>H ${tick.high24h.toLocaleString()}</span>
                </div>
              )}

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectPairForChart(pair.symbol)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
                >
                  <CandlestickChart className="h-3.5 w-3.5" />
                  <span>Open Chart & AI</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleWatchlist(pair.symbol)}
                  title={isWatched ? 'Remove from Watchlist' : 'Add to Watchlist'}
                  className={`rounded-xl border p-2 transition ${
                    isWatched
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
