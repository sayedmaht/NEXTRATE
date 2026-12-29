import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  AssetCatalogItem,
  DynamicTickerItem,
  FiatRates,
  Ticker,
} from '@nextrate/shared';
import { fetchMarketTickers } from '../lib/apiClient';
import { buildAssetCatalog, fetchFiatRates } from '../lib/fiatEngine';
import { notify } from '../lib/notify';
import { marketStream, type ConnectionTelemetry } from '../lib/wsManager';

interface MarketContextValue {
  tickers: Record<string, Ticker>;
  cryptoCatalog: DynamicTickerItem[];
  fiatRates: FiatRates | null;
  fiatRefreshing: boolean;
  assetCatalog: AssetCatalogItem[];
  cryptoCount: number;
  fiatCount: number;
  metalCount: number;
  connTelemetry: ConnectionTelemetry;
  refreshFiat: () => Promise<void>;
  refreshMarketCatalog: () => Promise<void>;
}

const MarketContext = createContext<MarketContextValue | null>(null);

export function MarketProvider({ children }: { children: ReactNode }) {
  const [tickers, setTickers] = useState<Record<string, Ticker>>({});
  const [cryptoCatalog, setCryptoCatalog] = useState<DynamicTickerItem[]>([]);
  const [fiatRates, setFiatRates] = useState<FiatRates | null>(null);
  const [fiatRefreshing, setFiatRefreshing] = useState(false);
  const [connTelemetry, setConnTelemetry] = useState<ConnectionTelemetry>(
    marketStream.getTelemetry(),
  );
  const prevStreamStateRef = useRef<ConnectionTelemetry['state']>('reconnecting');

  useEffect(() => {
    let cancelled = false;
    const unsubTickers = marketStream.subscribeTickers(setTickers);
    const unsubTelemetry = marketStream.subscribeTelemetry((next) => {
      setConnTelemetry(next);
      if (
        prevStreamStateRef.current !== 'failover' &&
        next.state === 'failover'
      ) {
        notify.warning('Switched to Coinbase failover WebSocket stream');
      }
      prevStreamStateRef.current = next.state;
    });

    const startAfterPaint = () => {
      if (cancelled) return;
      marketStream.start();
    };
    const rafId = requestAnimationFrame(() => {
      setTimeout(startAfterPaint, 0);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      unsubTickers();
      unsubTelemetry();
      marketStream.stop();
    };
  }, []);

  const refreshFiat = useCallback(async () => {
    setFiatRefreshing(true);
    try {
      const rates = await fetchFiatRates();
      setFiatRates(rates);
    } catch {
      // Retain existing rates if offline
    } finally {
      setFiatRefreshing(false);
    }
  }, []);

  const refreshMarketCatalog = useCallback(async () => {
    try {
      const res = await fetchMarketTickers();
      setCryptoCatalog(res.tickers);
      marketStream.seedTickers(res.tickers);
    } catch {
      // Gracefully keep WS + fallback rates
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const initTimer = setTimeout(() => {
      if (cancelled) return;
      void refreshFiat();
      void refreshMarketCatalog();
    }, 0);
    const fiatTimer = setInterval(() => void refreshFiat(), 180_000);
    const catalogTimer = setInterval(() => void refreshMarketCatalog(), 60_000);
    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      clearInterval(fiatTimer);
      clearInterval(catalogTimer);
    };
  }, [refreshFiat, refreshMarketCatalog]);

  const assetCatalog = useMemo(
    () => buildAssetCatalog({ tickers, cryptoCatalog, fiatRates }),
    [tickers, cryptoCatalog, fiatRates],
  );

  const counts = useMemo(() => {
    let cryptoCount = 0;
    let fiatCount = 0;
    let metalCount = 0;
    for (const item of assetCatalog) {
      if (item.category === 'crypto') cryptoCount += 1;
      else if (item.category === 'fiat') fiatCount += 1;
      else metalCount += 1;
    }
    return { cryptoCount, fiatCount, metalCount };
  }, [assetCatalog]);

  const value = useMemo<MarketContextValue>(
    () => ({
      tickers,
      cryptoCatalog,
      fiatRates,
      fiatRefreshing,
      assetCatalog,
      ...counts,
      connTelemetry,
      refreshFiat,
      refreshMarketCatalog,
    }),
    [
      tickers,
      cryptoCatalog,
      fiatRates,
      fiatRefreshing,
      assetCatalog,
      counts,
      connTelemetry,
      refreshFiat,
      refreshMarketCatalog,
    ],
  );

  return (
    <MarketContext.Provider value={value}>{children}</MarketContext.Provider>
  );
}

export function useMarket(): MarketContextValue {
  const ctx = useContext(MarketContext);
  if (!ctx) {
    throw new Error('useMarket must be used inside MarketProvider');
  }
  return ctx;
}
