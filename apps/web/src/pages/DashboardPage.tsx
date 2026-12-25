import {
  DEFAULT_CRYPTO_PAIRS,
  FEATURED_CURRENCIES,
  type CrowdOdd,
  type FiatRates,
  type Ticker,
} from '@nextrate/shared';
import {
  ArrowLeftRight,
  Flame,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CrowdOddsCard } from '../components/CrowdOddsCard';

interface DashboardPageProps {
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
  searchQuery: string;
  odds: CrowdOdd[];
  oddsLoading: boolean;
  onOpenPairChart: (symbol: string) => void;
  onConvertPair: (from: string, to: string) => void;
  onNavigateMarkets: () => void;
}

export function DashboardPage({
  tickers,
  fiatRates,
  searchQuery,
  odds,
  oddsLoading,
  onOpenPairChart,
  onConvertPair,
  onNavigateMarkets,
}: DashboardPageProps) {
  const q = searchQuery.trim().toLowerCase();

  const liveCryptoList = DEFAULT_CRYPTO_PAIRS.filter((p) => {
    if (!q) return true;
    return (
      p.symbol.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.base.toLowerCase().includes(q)
    );
  });

  const fiatList = FEATURED_CURRENCIES.filter((c) => {
    if (c.code === 'USD') return false;
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  });

  // Compute Top Gainer (24h) from live stream
  let topMover = DEFAULT_CRYPTO_PAIRS[0];
  let topPct = -Infinity;
  for (const pair of DEFAULT_CRYPTO_PAIRS) {
    const pct = tickers[pair.symbol]?.changePercent24h;
    if (typeof pct === 'number' && pct > topPct) {
      topPct = pct;
      topMover = pair;
    }
  }

  const btcTick = tickers['BTCUSDT'];
  const totalFiatCount = fiatRates ? Object.keys(fiatRates.rates).length : 200;

  return (
    <div className="space-y-6">
      {/* 4-Card Stats Row (authentic v1 Dashboard) */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="neu-card bg-[#DBEAFE] p-4">
          <div className="text-xl">🪙</div>
          <div className="mt-1 text-2xl font-bold text-[#1A1A1A] tabular-nums">
            {DEFAULT_CRYPTO_PAIRS.length}
          </div>
          <div className="text-xs font-bold uppercase text-[#52525B]">
            Live Crypto Streams
          </div>
        </div>

        <div className="neu-card bg-[#DCFCE7] p-4">
          <div className="text-xl">💵</div>
          <div className="mt-1 text-2xl font-bold text-[#1A1A1A] tabular-nums">
            {totalFiatCount}+
          </div>
          <div className="text-xs font-bold uppercase text-[#52525B]">
            Fiat & Metals
          </div>
        </div>

        <div className="neu-card bg-[#FEF08A] p-4">
          <div className="text-xl">⚡</div>
          <div className="mt-1 text-2xl font-bold text-[#1A1A1A] tabular-nums">
            {btcTick ? `$${btcTick.price.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : '—'}
          </div>
          <div className="flex items-center justify-between text-xs font-bold uppercase text-[#52525B]">
            <span>Bitcoin Spot</span>
            {btcTick && (
              <span
                className={
                  btcTick.changePercent24h >= 0
                    ? 'text-[#16A34A]'
                    : 'text-[#DC2626]'
                }
              >
                {btcTick.changePercent24h >= 0 ? '↑' : '↓'}{' '}
                {Math.abs(btcTick.changePercent24h).toFixed(2)}%
              </span>
            )}
          </div>
        </div>

        <div className="neu-card bg-[#FFE4E6] p-4">
          <div className="text-xl">🔥</div>
          <div className="mt-1 text-2xl font-bold text-[#1A1A1A] tabular-nums">
            {topPct > -Infinity ? topMover.base : '—'}
          </div>
          <div className="flex items-center justify-between text-xs font-bold uppercase text-[#52525B]">
            <span>Top Gainer</span>
            {topPct > -Infinity && (
              <span
                className={
                  topPct >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }
              >
                {topPct >= 0 ? '+' : ''}
                {topPct.toFixed(2)}%
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Trending Cryptocurrencies Grid */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-lg font-bold uppercase text-[#1A1A1A]">
              <Flame className="h-5 w-5 text-[#EA580C]" />
              <span>Trending Cryptocurrencies</span>
            </h2>
            <p className="text-xs font-medium text-[#52525B]">
              Sub-second WebSocket prices — click any asset to open Pro Chart & AI Desk
            </p>
          </div>

          <button
            type="button"
            onClick={onNavigateMarkets}
            className="neu-btn bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold uppercase text-[#1A1A1A]"
          >
            View All Markets →
          </button>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {liveCryptoList.slice(0, 8).map((pair) => {
            const tick = tickers[pair.symbol];
            const pct = tick?.changePercent24h ?? 0;
            const up = pct >= 0;

            return (
              <div
                key={pair.symbol}
                role="button"
                tabIndex={0}
                onClick={() => onOpenPairChart(pair.symbol)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenPairChart(pair.symbol);
                  }
                }}
                className="neu-card-hover group cursor-pointer p-4 text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="border border-[#1A1A1A] bg-[#FACC15] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
                      {pair.base}
                    </span>
                    <h3 className="font-display mt-1.5 text-sm font-bold text-[#1A1A1A]">
                      {pair.name}
                    </h3>
                  </div>

                  <span
                    className={`inline-flex items-center gap-0.5 border-2 border-[#1A1A1A] px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      up
                        ? 'bg-[#DCFCE7] text-[#15803D]'
                        : 'bg-[#FFE4E6] text-[#BE123C]'
                    }`}
                  >
                    {up ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {up ? '+' : ''}
                    {pct.toFixed(2)}%
                  </span>
                </div>

                <div className="mt-3 text-xl font-bold text-[#1A1A1A] tabular-nums">
                  {tick
                    ? `$${tick.price.toLocaleString('en-US', {
                        minimumFractionDigits: pair.decimals,
                        maximumFractionDigits: pair.decimals,
                      })}`
                    : 'Connecting…'}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#1A1A1A]/15 pt-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#52525B] transition-colors group-hover:text-[#3B82F6]">
                    Chart & AI →
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onConvertPair(pair.base, 'INR');
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center border border-[#1A1A1A]/30 bg-[#FFF8E7] text-[#1A1A1A] transition hover:border-[#1A1A1A] hover:bg-[#FACC15]"
                    title={`Convert ${pair.base} to INR`}
                    aria-label={`Convert ${pair.base} to INR`}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Popular Fiat Currencies & Metals Grid + Crowd Odds */}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <div className="mb-3">
            <h2 className="font-display text-lg font-bold uppercase text-[#1A1A1A]">
              💵 Popular Fiat & Metals (vs 1 USD)
            </h2>
            <p className="text-xs font-medium text-[#52525B]">
              Zero-rate-limit global rates — click any card to launch the Converter
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {fiatList.map((currency) => {
              const rate = fiatRates?.rates[currency.code.toLowerCase()];
              return (
                <button
                  key={currency.code}
                  type="button"
                  onClick={() => onConvertPair('USD', currency.code)}
                  className="neu-card-hover p-3.5 text-left"
                >
                  <div className="flex items-center justify-between">
                    <span className="border border-[#1A1A1A] bg-[#FFF8E7] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
                      {currency.code}
                    </span>
                    <span className="text-xs font-bold text-[#52525B]">
                      {currency.symbolChar}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-bold text-[#52525B]">
                    {currency.name}
                  </div>
                  <div className="mt-1 text-base font-bold text-[#1A1A1A] tabular-nums">
                    {rate
                      ? rate >= 10
                        ? rate.toLocaleString('en-US', {
                            maximumFractionDigits: 2,
                          })
                        : rate.toLocaleString('en-US', {
                            maximumFractionDigits: 4,
                          })
                      : '—'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-4">
          <CrowdOddsCard asset="BTC" odds={odds} loading={oddsLoading} />
        </div>
      </div>
    </div>
  );
}
