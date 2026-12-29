import { useMemo } from 'react';
import { toChartSymbol, type CrowdOdd } from '@nextrate/shared';
import {
  ArrowLeftRight,
  Flame,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CrowdOddsCard } from '../components/CrowdOddsCard';
import { useMarket } from '../context/MarketContext';

interface DashboardPageProps {
  searchQuery: string;
  odds: CrowdOdd[];
  oddsLoading: boolean;
  onOpenPairChart: (symbol: string) => void;
  onConvertPair: (from: string, to: string) => void;
  onNavigateMarkets: () => void;
}

const DASHBOARD_FIAT_CODES = [
  'INR',
  'EUR',
  'GBP',
  'JPY',
  'AED',
  'SGD',
  'CAD',
  'AUD',
  'CHF',
  'XAU',
  'XAG',
  'XPT',
];

function formatSpot(price: number | null): string {
  if (price === null || !Number.isFinite(price)) return 'Connecting…';
  if (price >= 1000) {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (price >= 1) {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })}`;
  }
  return `$${price.toFixed(6)}`;
}

export function DashboardPage({
  searchQuery,
  odds,
  oddsLoading,
  onOpenPairChart,
  onConvertPair,
  onNavigateMarkets,
}: DashboardPageProps) {
  const {
    tickers,
    fiatRates,
    assetCatalog,
    cryptoCount,
    fiatCount,
    metalCount,
  } = useMarket();

  const q = searchQuery.trim().toLowerCase();

  const cryptoAssets = useMemo(
    () =>
      assetCatalog.filter((a) => {
        if (a.category !== 'crypto') return false;
        if (!q) return true;
        return (
          a.code.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.keywords.includes(q)
        );
      }),
    [assetCatalog, q],
  );

  const fiatAndMetalAssets = useMemo(() => {
    const nonCrypto = assetCatalog.filter((a) => a.category !== 'crypto');
    if (q) {
      return nonCrypto.filter(
        (a) =>
          a.code.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.keywords.includes(q),
      );
    }
    const orderMap = new Map(DASHBOARD_FIAT_CODES.map((c, i) => [c, i]));
    return nonCrypto
      .filter((a) => orderMap.has(a.code))
      .sort((a, b) => (orderMap.get(a.code) ?? 99) - (orderMap.get(b.code) ?? 99));
  }, [assetCatalog, q]);

  const topMover = useMemo(() => {
    let bestCode = '—';
    let bestPct = -Infinity;
    for (const a of cryptoAssets.slice(0, 100)) {
      const pct = tickers[`${a.code}USDT`]?.changePercent24h ?? a.change24h;
      if (typeof pct === 'number' && pct > bestPct) {
        bestPct = pct;
        bestCode = a.code;
      }
    }
    return { code: bestCode, pct: bestPct };
  }, [cryptoAssets, tickers]);

  const btcTick = tickers['BTCUSDT'];

  return (
    <div className="space-y-6">
      {/* 4-Card Stats Row using live unified MarketContext counts */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="neu-card flex min-h-[108px] flex-col justify-between bg-[#DBEAFE] p-4">
          <div className="text-xl leading-none" aria-hidden="true">🪙</div>
          <div className="mt-1 font-mono text-2xl font-bold leading-tight text-[#111111] tabular-nums">
            {cryptoCount}
          </div>
          <div className="min-h-[16px] text-xs font-bold uppercase text-[#3F3F46]">
            Live Crypto Streams
          </div>
        </div>

        <div className="neu-card flex min-h-[108px] flex-col justify-between bg-[#DCFCE7] p-4">
          <div className="text-xl leading-none" aria-hidden="true">💵</div>
          <div className="mt-1 font-mono text-2xl font-bold leading-tight text-[#111111] tabular-nums">
            {fiatCount + metalCount}
          </div>
          <div className="min-h-[16px] text-xs font-bold uppercase text-[#3F3F46]">
            {fiatCount} Fiat + {metalCount} Metals
          </div>
        </div>

        <div className="neu-card flex min-h-[108px] flex-col justify-between bg-[#FDE047] p-4">
          <div className="text-xl leading-none" aria-hidden="true">⚡</div>
          <div className="mt-1 font-mono text-2xl font-bold leading-tight text-[#111111] tabular-nums">
            {btcTick
              ? `$${btcTick.price.toLocaleString('en-US', {
                  maximumFractionDigits: 0,
                })}`
              : '—'}
          </div>
          <div className="flex min-h-[16px] items-center justify-between gap-1 text-xs font-bold uppercase text-[#3F3F46]">
            <span>Bitcoin Spot</span>
            <span
              className={`tabular-nums ${
                !btcTick
                  ? 'text-[#3F3F46]'
                  : btcTick.changePercent24h >= 0
                    ? 'text-[#14532D]'
                    : 'text-[#991B1B]'
              }`}
            >
              {btcTick
                ? `${btcTick.changePercent24h >= 0 ? '↑' : '↓'} ${Math.abs(btcTick.changePercent24h).toFixed(2)}%`
                : '—'}
            </span>
          </div>
        </div>

        <div className="neu-card flex min-h-[108px] flex-col justify-between bg-[#FFE4E6] p-4">
          <div className="text-xl leading-none" aria-hidden="true">🔥</div>
          <div className="mt-1 font-mono text-2xl font-bold leading-tight text-[#111111] tabular-nums">
            {topMover.code}
          </div>
          <div className="flex min-h-[16px] items-center justify-between gap-1 text-xs font-bold uppercase text-[#3F3F46]">
            <span>Top Gainer</span>
            <span
              className={`tabular-nums ${
                topMover.pct === -Infinity
                  ? 'text-[#3F3F46]'
                  : topMover.pct >= 0
                    ? 'text-[#14532D]'
                    : 'text-[#991B1B]'
              }`}
            >
              {topMover.pct > -Infinity
                ? `${topMover.pct >= 0 ? '+' : ''}${topMover.pct.toFixed(2)}%`
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Trending Cryptocurrencies Grid */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold uppercase leading-tight text-[#111111]">
              <Flame className="h-5 w-5 shrink-0 text-[#C2410C]" aria-hidden="true" />
              <span>Trending Crypto ({cryptoCount} Live)</span>
            </h2>
            <p className="text-xs font-medium text-[#3F3F46]">
              Sub-second WebSocket prices — click any card to launch Chart &amp; AI
            </p>
          </div>

          <button
            type="button"
            onClick={onNavigateMarkets}
            className="neu-btn shrink-0 whitespace-nowrap bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold uppercase text-[#111111]"
          >
            Browse All {cryptoCount} →
          </button>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {cryptoAssets.slice(0, 8).map((item) => {
            const pairSymbol = `${item.code}USDT`;
            const tick = tickers[pairSymbol];
            const price = tick?.price ?? item.priceUsd;
            const pct = tick?.changePercent24h ?? item.change24h ?? 0;
            const up = pct >= 0;

            return (
              <div
                key={pairSymbol}
                role="button"
                tabIndex={0}
                onClick={() => onOpenPairChart(pairSymbol)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenPairChart(pairSymbol);
                  }
                }}
                className="neu-card-hover group flex min-h-[142px] cursor-pointer flex-col justify-between p-4 text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="border border-[#111111] bg-[#FDE047] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
                      {item.code}
                    </span>
                    <h3 className="font-display mt-1.5 truncate text-sm font-bold text-[#111111]">
                      {item.name}
                    </h3>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-0.5 border-2 border-[#111111] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      up
                        ? 'bg-[#DCFCE7] text-[#14532D]'
                        : 'bg-[#FFE4E6] text-[#991B1B]'
                    }`}
                  >
                    {up ? (
                      <TrendingUp className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="h-3 w-3" aria-hidden="true" />
                    )}
                    {up ? '+' : ''}
                    {pct.toFixed(2)}%
                  </span>
                </div>

                <div className="mt-3 font-mono text-xl font-bold leading-tight text-[#111111] tabular-nums">
                  {formatSpot(price)}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#E4E4E7] pt-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[#3F3F46] transition-colors group-hover:text-[#0369A1]">
                    Chart &amp; AI →
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onConvertPair(item.code, 'INR');
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center border border-[#111111]/40 bg-[#F7F6F2] text-[#111111] transition hover:border-[#111111] hover:bg-[#FDE047]"
                    title={`Convert ${item.code} to INR`}
                    aria-label={`Convert ${item.code} to INR`}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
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
            <h2 className="font-display text-lg font-bold uppercase leading-tight text-[#111111]">
              💵 Popular Fiat &amp; Metals (vs 1 USD)
            </h2>
            <p className="text-xs font-medium text-[#3F3F46]">
              Zero-rate-limit global rates ({fiatCount} Fiat + {metalCount}{' '}
              Metals) — click any card for Chart &amp; AI or quick Convert
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {fiatAndMetalAssets.slice(0, 12).map((currency) => {
              const rate = fiatRates?.rates[currency.code.toLowerCase()];
              const chartSym = toChartSymbol(currency.code, currency.category);
              return (
                <div
                  key={currency.code}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenPairChart(chartSym)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenPairChart(chartSym);
                    }
                  }}
                  className="neu-card-hover group flex min-h-[128px] cursor-pointer flex-col justify-between p-3.5 text-left"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="border border-[#111111] bg-[#F7F6F2] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
                        {currency.countryFlag ? `${currency.countryFlag} ` : ''}
                        {currency.code}
                      </span>
                      <span className="text-xs font-bold text-[#3F3F46]">
                        {currency.symbolChar}
                      </span>
                    </div>
                    <div className="mt-1.5 truncate text-xs font-bold text-[#3F3F46]">
                      {currency.name}
                    </div>
                    <div className="mt-1 font-mono text-base font-bold leading-tight text-[#111111] tabular-nums">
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
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-[#E4E4E7] pt-2">
                    <span className="text-[10px] font-bold uppercase text-[#3F3F46] group-hover:text-[#0369A1]">
                      Chart &amp; AI →
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onConvertPair('USD', currency.code);
                      }}
                      className="inline-flex h-6 w-6 items-center justify-center border border-[#111111]/40 bg-[#F7F6F2] text-[#111111] transition hover:border-[#111111] hover:bg-[#FDE047]"
                      title={`Convert USD to ${currency.code}`}
                      aria-label={`Convert USD to ${currency.code}`}
                    >
                      <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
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
