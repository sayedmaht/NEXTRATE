import { useState } from 'react';
import {
  DEFAULT_CRYPTO_PAIRS,
  FEATURED_CURRENCIES,
  type FiatRates,
  type Ticker,
  type WatchlistItem,
} from '@nextrate/shared';
import { ArrowLeftRight, Bookmark, CandlestickChart, Search } from 'lucide-react';

interface MarketsPageProps {
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
  activeSymbol: string;
  watchlist: WatchlistItem[];
  onSelectPairForChart: (symbol: string) => void;
  onConvertPair: (from: string, to: string) => void;
  onToggleWatchlist: (symbol: string) => void;
}

export function MarketsPage({
  tickers,
  fiatRates,
  activeSymbol,
  watchlist,
  onSelectPairForChart,
  onConvertPair,
  onToggleWatchlist,
}: MarketsPageProps) {
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<'crypto' | 'fiat'>('crypto');

  const q = query.trim().toLowerCase();

  const filteredCrypto = DEFAULT_CRYPTO_PAIRS.filter((pair) => {
    if (!q) return true;
    return (
      pair.symbol.toLowerCase().includes(q) ||
      pair.name.toLowerCase().includes(q) ||
      pair.base.toLowerCase().includes(q)
    );
  });

  const filteredFiat = FEATURED_CURRENCIES.filter((c) => {
    if (!q) return true;
    return c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
  });

  const watchedSymbols = new Set(watchlist.map((w) => w.symbol));

  return (
    <div className="neu-card-lg p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-block border-2 border-[#1A1A1A] bg-[#84CC16] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
            Live Exchange Feed
          </span>
          <h2 className="font-display mt-1 text-xl font-bold uppercase text-[#1A1A1A]">
            🪙 Markets & Fiat Directory
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border-2 border-[#1A1A1A] bg-[#FFF8E7] p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setSegment('crypto')}
              className={`px-3 py-1.5 ${
                segment === 'crypto' ? 'bg-[#3B82F6] text-white' : 'text-[#1A1A1A]'
              }`}
            >
              Crypto ({DEFAULT_CRYPTO_PAIRS.length})
            </button>
            <button
              type="button"
              onClick={() => setSegment('fiat')}
              className={`px-3 py-1.5 ${
                segment === 'fiat' ? 'bg-[#FACC15] text-[#1A1A1A]' : 'text-[#1A1A1A]'
              }`}
            >
              Fiat & Metals
            </button>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter BTC, INR, XAU…"
              className="neu-input w-full py-2 pl-9 pr-3 text-xs font-bold"
            />
          </div>
        </div>
      </div>

      {segment === 'crypto' ? (
        <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
          {filteredCrypto.map((pair) => {
            const tick = tickers[pair.symbol];
            const pct = tick?.changePercent24h ?? 0;
            const up = pct >= 0;
            const isSelected = activeSymbol === pair.symbol;
            const isWatched = watchedSymbols.has(pair.symbol);

            return (
              <div
                key={pair.symbol}
                className={`neu-card p-4 ${
                  isSelected ? 'bg-[#EFF6FF]' : 'bg-[#FFFFFF]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-bold text-[#1A1A1A]">
                        {pair.base}
                      </span>
                      <span className="text-xs font-bold text-[#52525B]">
                        / {pair.quote}
                      </span>
                      {tick && (
                        <span className="border border-[#1A1A1A] bg-[#FFF8E7] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
                          {tick.source}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-medium text-[#52525B]">
                      {pair.name}
                    </p>
                  </div>

                  <div className="text-right tabular-nums">
                    <div className="text-base font-bold text-[#1A1A1A]">
                      {tick
                        ? `$${tick.price.toLocaleString('en-US', {
                            minimumFractionDigits: pair.decimals,
                            maximumFractionDigits: pair.decimals,
                          })}`
                        : 'Connecting…'}
                    </div>
                    <div
                      className={`mt-1 inline-flex border border-[#1A1A1A] px-1.5 py-0.5 text-[11px] font-bold ${
                        up
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#FFE4E6] text-[#BE123C]'
                      }`}
                    >
                      {up ? '+' : ''}
                      {pct.toFixed(2)}%
                    </div>
                  </div>
                </div>

                {tick && (
                  <div className="mt-3 flex items-center justify-between text-[11px] font-bold text-[#52525B] tabular-nums">
                    <span>24H LOW ${tick.low24h.toLocaleString()}</span>
                    <span>24H HIGH ${tick.high24h.toLocaleString()}</span>
                  </div>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPairForChart(pair.symbol)}
                    className="neu-btn inline-flex flex-1 items-center justify-center gap-1.5 bg-[#3B82F6] py-2 text-xs font-bold uppercase text-white"
                  >
                    <CandlestickChart className="h-3.5 w-3.5" />
                    <span>Open Chart & AI</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleWatchlist(pair.symbol)}
                    title={isWatched ? 'Remove from Watchlist' : 'Add to Watchlist'}
                    className={`neu-btn p-2 ${
                      isWatched
                        ? 'bg-[#FACC15] text-[#1A1A1A]'
                        : 'bg-[#FFFFFF] text-[#1A1A1A]'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredFiat.map((c) => {
            const rate = fiatRates?.rates[c.code.toLowerCase()];
            return (
              <div key={c.code} className="neu-card bg-[#FFFFFF] p-4">
                <div className="flex items-center justify-between">
                  <span className="border border-[#1A1A1A] bg-[#FACC15] px-2 py-0.5 text-xs font-bold text-[#1A1A1A]">
                    {c.code}
                  </span>
                  <span className="text-xs font-bold uppercase text-[#52525B]">
                    {c.assetType}
                  </span>
                </div>
                <div className="mt-2 text-sm font-bold text-[#1A1A1A]">
                  {c.name}
                </div>
                <div className="mt-1 text-lg font-bold text-[#1A1A1A] tabular-nums">
                  {rate ? `1 USD = ${rate.toFixed(4)} ${c.code}` : '—'}
                </div>
                <button
                  type="button"
                  onClick={() => onConvertPair('USD', c.code)}
                  className="neu-btn mt-3 flex w-full items-center justify-center gap-1.5 bg-[#FFF8E7] py-1.5 text-xs font-bold uppercase text-[#1A1A1A]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>Convert USD → {c.code}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
