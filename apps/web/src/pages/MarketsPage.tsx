import { useMemo, useState } from 'react';
import {
  toChartSymbol,
  type AssetCatalogItem,
  type FiatRates,
  type Ticker,
  type UserProfile,
  type WatchlistItem,
} from '@nextrate/shared';
import {
  ArrowLeftRight,
  Bookmark,
  CandlestickChart,
  Crown,
  Search,
} from 'lucide-react';
import { canUseFeature } from '../lib/entitlements';

interface MarketsPageProps {
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
  assetCatalog: AssetCatalogItem[];
  activeSymbol: string;
  watchlist: WatchlistItem[];
  profile: UserProfile | null;
  onUnlockPro: () => void;
  onSelectPairForChart: (symbol: string) => void;
  onConvertPair: (from: string, to: string) => void;
  onToggleWatchlist: (symbol: string) => void;
}

type ScreenerPreset =
  | 'all'
  | 'volume_surge'
  | 'momentum_breakout'
  | 'dip_watch'
  | 'high_volatility';

function formatPrice(price: number): string {
  if (price >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (price >= 1) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return price.toFixed(6);
}

export function MarketsPage({
  tickers,
  fiatRates,
  assetCatalog,
  activeSymbol,
  watchlist,
  profile,
  onUnlockPro,
  onSelectPairForChart,
  onConvertPair,
  onToggleWatchlist,
}: MarketsPageProps) {
  const screenerGate = canUseFeature(profile, 'pro_screener');

  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<'crypto' | 'fiat'>('crypto');
  const [preset, setPreset] = useState<ScreenerPreset>('all');
  const [minPct, setMinPct] = useState('');
  const [maxPct, setMaxPct] = useState('');
  const [minVolUsd, setMinVolUsd] = useState('');
  const [limit, setLimit] = useState(50);

  const q = query.trim().toLowerCase();

  const cryptoItems = useMemo(
    () => assetCatalog.filter((a) => a.category === 'crypto'),
    [assetCatalog],
  );

  const fiatItems = useMemo(
    () => assetCatalog.filter((a) => a.category !== 'crypto'),
    [assetCatalog],
  );

  const filteredCryptoAll = useMemo(() => {
    const minChange = minPct.trim() === '' ? null : Number(minPct);
    const maxChange = maxPct.trim() === '' ? null : Number(maxPct);
    const minVol = minVolUsd.trim() === '' ? null : Number(minVolUsd);

    let list = cryptoItems.filter((item) => {
      if (q) {
        const hit =
          item.code.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.keywords.includes(q);
        if (!hit) return false;
      }

      const tick = tickers[`${item.code}USDT`];
      const pct = tick?.changePercent24h ?? item.change24h ?? 0;
      const vol = tick?.quoteVolume24h ?? item.volume24h ?? 0;
      const price = tick?.price ?? item.priceUsd ?? 0;
      const high = tick?.high24h ?? price;
      const low = tick?.low24h ?? price;
      const rangePct = low > 0 ? ((high - low) / low) * 100 : 0;

      if (minChange !== null && Number.isFinite(minChange) && pct < minChange) {
        return false;
      }
      if (maxChange !== null && Number.isFinite(maxChange) && pct > maxChange) {
        return false;
      }
      if (minVol !== null && Number.isFinite(minVol) && vol < minVol) {
        return false;
      }

      if (preset === 'momentum_breakout') {
        const nearHigh = high > 0 ? price >= high * 0.97 : false;
        return pct >= 5 && nearHigh;
      }
      if (preset === 'dip_watch') {
        return pct <= -5 && vol >= 2_000_000;
      }
      if (preset === 'high_volatility') {
        return rangePct >= 8;
      }
      return true;
    });

    if (preset === 'volume_surge') {
      list = [...list].sort(
        (a, b) =>
          (tickers[`${b.code}USDT`]?.quoteVolume24h ?? b.volume24h ?? 0) -
          (tickers[`${a.code}USDT`]?.quoteVolume24h ?? a.volume24h ?? 0),
      );
    } else if (preset === 'high_volatility') {
      list = [...list].sort((a, b) => {
        const tA = tickers[`${a.code}USDT`];
        const tB = tickers[`${b.code}USDT`];
        const rA = tA && tA.low24h > 0 ? (tA.high24h - tA.low24h) / tA.low24h : 0;
        const rB = tB && tB.low24h > 0 ? (tB.high24h - tB.low24h) / tB.low24h : 0;
        return rB - rA;
      });
    }

    return list;
  }, [cryptoItems, q, tickers, preset, minPct, maxPct, minVolUsd]);

  const filteredFiatAll = useMemo(() => {
    if (!q) return fiatItems;
    return fiatItems.filter(
      (a) =>
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.keywords.includes(q),
    );
  }, [fiatItems, q]);

  const visibleCrypto = q
    ? filteredCryptoAll
    : filteredCryptoAll.slice(0, limit);
  const visibleFiat = q ? filteredFiatAll : filteredFiatAll.slice(0, limit);

  const watchedSymbols = useMemo(
    () => new Set(watchlist.map((w) => w.symbol)),
    [watchlist],
  );

  const isProScreenerActive =
    preset !== 'all' ||
    minPct.trim() !== '' ||
    maxPct.trim() !== '' ||
    minVolUsd.trim() !== '';

  return (
    <div className="neu-card-lg p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-block border-2 border-[#111111] bg-[#FDE047] px-2 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
            {assetCatalog.length}+ Live Assets
          </span>
          <h2 className="font-display mt-1 text-xl font-bold uppercase text-[#111111]">
            🪙 Markets &amp; Pro Breakout Radar
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border-2 border-[#111111] bg-[#F7F6F2] p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setSegment('crypto');
                setLimit(50);
              }}
              className={`px-3 py-1.5 ${
                segment === 'crypto'
                  ? 'bg-[#0369A1] text-white'
                  : 'text-[#111111]'
              }`}
            >
              Crypto ({cryptoItems.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSegment('fiat');
                setLimit(50);
              }}
              className={`px-3 py-1.5 ${
                segment === 'fiat'
                  ? 'bg-[#FDE047] text-[#111111]'
                  : 'text-[#111111]'
              }`}
            >
              Fiat &amp; Metals ({fiatItems.length})
            </button>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all 500+ assets…"
              className="neu-input w-full py-2 pl-9 pr-3 text-xs font-bold"
            />
          </div>
        </div>
      </div>

      {/* PRO FEATURE 2: Pro Screener Toolbar */}
      {segment === 'crypto' && (
        <div className="mt-4 space-y-3 border-2 border-[#111111] bg-[#F7F6F2] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-extrabold uppercase text-[#111111]">
              ⚡ Pro Breakout &amp; Oversold Radar ({filteredCryptoAll.length}{' '}
              matches)
            </span>
            {isProScreenerActive && (
              <button
                type="button"
                onClick={() => {
                  setPreset('all');
                  setMinPct('');
                  setMaxPct('');
                  setMinVolUsd('');
                }}
                className="text-[11px] font-bold text-[#0369A1] underline"
              >
                Reset Filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All Coins' },
                { id: 'volume_surge', label: '🔥 Volume Surge' },
                { id: 'momentum_breakout', label: '🚀 Momentum Breakout' },
                { id: 'dip_watch', label: '🩸 Dip / Pullback Watch' },
                { id: 'high_volatility', label: '⚡ High Volatility' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`neu-btn px-2.5 py-1 text-[11px] font-bold ${
                  preset === p.id
                    ? 'bg-[#0369A1] text-white'
                    : 'bg-[#FFFFFF] text-[#111111]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              step="any"
              value={minPct}
              onChange={(e) => setMinPct(e.target.value)}
              placeholder="Min 24h %"
              className="neu-input px-2.5 py-1.5 text-xs font-bold tabular-nums"
            />
            <input
              type="number"
              step="any"
              value={maxPct}
              onChange={(e) => setMaxPct(e.target.value)}
              placeholder="Max 24h %"
              className="neu-input px-2.5 py-1.5 text-xs font-bold tabular-nums"
            />
            <input
              type="number"
              step="any"
              value={minVolUsd}
              onChange={(e) => setMinVolUsd(e.target.value)}
              placeholder="Min Vol USD"
              className="neu-input px-2.5 py-1.5 text-xs font-bold tabular-nums"
            />
          </div>
        </div>
      )}

      {segment === 'crypto' ? (
        <>
          <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
            {visibleCrypto.map((item, idx) => {
              const pairSymbol = `${item.code}USDT`;
              const tick = tickers[pairSymbol];
              const price = tick?.price ?? item.priceUsd;
              const pct = tick?.changePercent24h ?? item.change24h ?? 0;
              const up = pct >= 0;
              const isSelected = activeSymbol === pairSymbol;
              const isWatched = watchedSymbols.has(pairSymbol);
              const lockedRow =
                isProScreenerActive && !screenerGate.allowed && idx >= 3;

              return (
                <div
                  key={pairSymbol}
                  className={`neu-card relative p-4 ${
                    isSelected ? 'bg-[#EFF6FF]' : 'bg-[#FFFFFF]'
                  }`}
                >
                  <div className={lockedRow ? 'select-none blur-sm' : ''}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-base font-bold text-[#111111]">
                            {item.code}
                          </span>
                          <span className="text-xs font-bold text-[#52525B]">
                            / USDT
                          </span>
                          {tick && (
                            <span className="border border-[#111111] bg-[#F7F6F2] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
                              {tick.source}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-[#52525B]">
                          {item.name}
                        </p>
                      </div>

                      <div className="text-right tabular-nums">
                        <div className="text-base font-bold text-[#111111]">
                          {price !== null
                            ? `$${formatPrice(price)}`
                            : 'Connecting…'}
                        </div>
                        <div
                          className={`mt-1 inline-flex border border-[#111111] px-1.5 py-0.5 text-[11px] font-bold ${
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
                        <span>24H LOW ${formatPrice(tick.low24h)}</span>
                        <span>24H HIGH ${formatPrice(tick.high24h)}</span>
                      </div>
                    )}

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectPairForChart(pairSymbol)}
                        className="neu-btn inline-flex flex-1 items-center justify-center gap-1.5 bg-[#0369A1] py-2 text-xs font-bold uppercase text-white"
                      >
                        <CandlestickChart className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open Chart &amp; AI</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(pairSymbol)}
                        title={
                          isWatched
                            ? 'Remove from Watchlist'
                            : 'Add to Watchlist'
                        }
                        aria-label={
                          isWatched
                            ? `Remove ${pairSymbol} from Watchlist`
                            : `Add ${pairSymbol} to Watchlist`
                        }
                        className={`neu-btn p-2 ${
                          isWatched
                            ? 'bg-[#FDE047] text-[#111111]'
                            : 'bg-[#FFFFFF] text-[#111111]'
                        }`}
                      >
                        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {lockedRow && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#FFFDF7]/60">
                      <button
                        type="button"
                        onClick={onUnlockPro}
                        className="neu-btn inline-flex items-center gap-1 bg-[#FDE047] px-3 py-1.5 text-[11px] font-bold uppercase text-[#111111]"
                      >
                        <Crown className="h-3 w-3" />
                        <span>[UNLOCK WITH PRO]</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!q && limit < filteredCryptoAll.length && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + 50)}
                className="neu-btn bg-[#FDE047] px-5 py-2 text-xs font-bold uppercase text-[#111111]"
              >
                Load More Crypto ({visibleCrypto.length}/{filteredCryptoAll.length})
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleFiat.map((c) => {
              const rate = fiatRates?.rates[c.code.toLowerCase()];
              return (
                <div key={c.code} className="neu-card bg-[#FFFFFF] p-4">
                  <div className="flex items-center justify-between">
                    <span className="border border-[#111111] bg-[#FDE047] px-2 py-0.5 text-xs font-bold text-[#111111]">
                      {c.countryFlag ? `${c.countryFlag} ` : ''}
                      {c.code}
                    </span>
                    <span className="text-xs font-bold uppercase text-[#52525B]">
                      {c.category}
                    </span>
                  </div>
                  <div className="mt-2 text-sm font-bold text-[#111111]">
                    {c.name}
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold text-[#111111] tabular-nums">
                    {rate ? `1 USD = ${rate.toFixed(4)} ${c.code}` : '—'}
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectPairForChart(toChartSymbol(c.code, c.category))
                      }
                      className="neu-btn flex flex-1 items-center justify-center gap-1.5 bg-[#0369A1] py-1.5 text-xs font-bold uppercase text-white"
                    >
                      <CandlestickChart className="h-3.5 w-3.5" />
                      <span>Chart &amp; AI</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onConvertPair('USD', c.code)}
                      className="neu-btn flex flex-1 items-center justify-center gap-1.5 bg-[#F7F6F2] py-1.5 text-xs font-bold uppercase text-[#111111]"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>Convert</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {!q && limit < filteredFiatAll.length && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + 50)}
                className="neu-btn bg-[#FDE047] px-5 py-2 text-xs font-bold uppercase text-[#111111]"
              >
                Load More Fiat ({visibleFiat.length}/{filteredFiatAll.length})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
