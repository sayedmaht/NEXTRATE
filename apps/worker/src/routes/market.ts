import { Hono } from 'hono';
import { z } from 'zod';
import {
  DEFAULT_CRYPTO_PAIRS,
  TimeframeSchema,
  type Candle,
  type CrowdOdd,
  type DynamicTickerItem,
  type Timeframe,
} from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import { resolveCryptoName } from '../services/cryptoNames.js';

export const marketRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

const KlinesQuerySchema = z.object({
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4,16}$/)
    .default('BTCUSDT'),
  interval: TimeframeSchema.default('15m'),
  limit: z.coerce.number().int().min(20).max(500).default(200),
});

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  Expires: '0',
};

const COINBASE_GRANULARITY: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

function resolveCoinbaseProductId(symbol: string): string {
  const known = DEFAULT_CRYPTO_PAIRS.find((p) => p.symbol === symbol);
  if (known?.coinbaseProductId) return known.coinbaseProductId;
  if (symbol.endsWith('USDT')) {
    return `${symbol.slice(0, -4)}-USD`;
  }
  if (symbol.endsWith('USD')) {
    return `${symbol.slice(0, -3)}-USD`;
  }
  return 'BTC-USD';
}

async function fetchBinanceKlines(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<Candle[]> {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`BINANCE_KLINES_${res.status}`);
  }
  const raw = (await res.json()) as Array<Array<string | number>>;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('BINANCE_KLINES_EMPTY');
  }

  return raw
    .map((k) => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    }))
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        c.open > 0 &&
        c.high > 0 &&
        c.low > 0 &&
        c.close > 0,
    );
}

async function fetchCoinbaseKlines(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<Candle[]> {
  const productId = resolveCoinbaseProductId(symbol);
  const granularity = COINBASE_GRANULARITY[interval];
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(productId)}/candles?granularity=${granularity}`;

  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'NextRateAI/2.0',
    },
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    throw new Error(`COINBASE_KLINES_${res.status}`);
  }

  // Coinbase returns [time, low, high, open, close, volume] descending
  const raw = (await res.json()) as Array<number[]>;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('COINBASE_KLINES_EMPTY');
  }

  return raw
    .slice(0, limit)
    .reverse()
    .map((c) => ({
      time: Math.floor(Number(c[0])),
      low: Number(c[1]),
      high: Number(c[2]),
      open: Number(c[3]),
      close: Number(c[4]),
      volume: Number(c[5]),
    }))
    .filter(
      (c) =>
        Number.isFinite(c.time) &&
        c.open > 0 &&
        c.high > 0 &&
        c.low > 0 &&
        c.close > 0,
    );
}

marketRoutes.get('/klines', async (c) => {
  const parsed = KlinesQuerySchema.safeParse({
    symbol: c.req.query('symbol'),
    interval: c.req.query('interval'),
    limit: c.req.query('limit'),
  });

  if (!parsed.success) {
    return c.json(
      { error: 'Invalid klines query parameters', details: parsed.error.flatten() },
      400,
      NO_STORE_HEADERS,
    );
  }

  const { symbol, interval, limit } = parsed.data;

  try {
    const candles = await fetchBinanceKlines(symbol, interval, limit);
    return c.json(
      { symbol, interval, source: 'binance', candles },
      200,
      NO_STORE_HEADERS,
    );
  } catch {
    try {
      const candles = await fetchCoinbaseKlines(symbol, interval, limit);
      return c.json(
        { symbol, interval, source: 'coinbase', candles },
        200,
        NO_STORE_HEADERS,
      );
    } catch {
      return c.json(
        {
          error: 'Unable to retrieve historical market candles from upstream exchanges',
          code: 'MARKET_DATA_UNAVAILABLE',
        },
        502,
        NO_STORE_HEADERS,
      );
    }
  }
});

interface PolymarketGammaMarket {
  id?: string;
  question?: string;
  slug?: string;
  outcomes?: string | string[];
  outcomePrices?: string | string[];
  volumeNum?: number;
  volume?: string | number;
  endDate?: string | null;
}

const ASSET_KEYWORDS: Record<string, string[]> = {
  BTC: ['bitcoin', 'btc'],
  ETH: ['ethereum', 'eth'],
  SOL: ['solana', 'sol'],
  XRP: ['xrp', 'ripple'],
  DOGE: ['doge', 'dogecoin'],
  USD: ['fed', 'federal reserve', 'rate cut', 'inflation', 'cpi', 'dollar', 'fomc'],
  MACRO: ['fed', 'bitcoin', 'crypto', 'ethereum', 'inflation', 'interest rate'],
};

function parseJsonArrayField(val: string | string[] | undefined): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

marketRoutes.get('/odds', async (c) => {
  const assetRaw = (c.req.query('asset') ?? 'BTC').trim().toUpperCase();
  const baseAsset = assetRaw.replace(/USDT$|USD$/, '') || 'BTC';
  const keywords = ASSET_KEYWORDS[baseAsset] ?? [
    baseAsset.toLowerCase(),
    'bitcoin',
    'crypto',
    'fed',
  ];

  try {
    const res = await fetch(
      'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=30&order=volume24hr&ascending=false',
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      },
    );

    if (!res.ok) {
      return c.json(
        { asset: baseAsset, odds: [], fetchedAt: Date.now() },
        200,
        NO_STORE_HEADERS,
      );
    }

    const markets = (await res.json()) as PolymarketGammaMarket[];
    if (!Array.isArray(markets)) {
      return c.json(
        { asset: baseAsset, odds: [], fetchedAt: Date.now() },
        200,
        NO_STORE_HEADERS,
      );
    }

    const matches: CrowdOdd[] = [];
    for (const m of markets) {
      const q = (m.question ?? '').trim();
      if (!q || !m.id || !m.slug) continue;

      const lower = q.toLowerCase();
      const isAssetMatch = keywords.some((kw) => lower.includes(kw));
      const isMacroMatch =
        lower.includes('bitcoin') ||
        lower.includes('crypto') ||
        lower.includes('fed ') ||
        lower.includes('fomc') ||
        lower.includes('interest rate');

      if (!isAssetMatch && !isMacroMatch) continue;

      const outcomes = parseJsonArrayField(m.outcomes);
      const prices = parseJsonArrayField(m.outcomePrices).map(Number);
      if (prices.length < 2 || prices.some((p) => !Number.isFinite(p))) continue;

      const yesIndex = outcomes.findIndex((o) => o.toLowerCase() === 'yes');
      const idx = yesIndex >= 0 ? yesIndex : 0;
      const yesProb = Math.min(100, Math.max(0, Math.round(prices[idx] * 1000) / 10));
      const noProb = Math.round((100 - yesProb) * 10) / 10;

      matches.push({
        id: String(m.id),
        question: q,
        slug: m.slug,
        yesPercent: yesProb,
        noPercent: noProb,
        volumeUsd: Number(m.volumeNum ?? m.volume ?? 0) || 0,
        endDate: m.endDate ?? null,
        url: `https://polymarket.com/event/${m.slug}`,
      });

      if (matches.length >= 4) break;
    }

    return c.json(
      { asset: baseAsset, odds: matches, fetchedAt: Date.now() },
      200,
      NO_STORE_HEADERS,
    );
  } catch {
    return c.json(
      { asset: baseAsset, odds: [], fetchedAt: Date.now() },
      200,
      NO_STORE_HEADERS,
    );
  }
});

interface Binance24hrTickerRaw {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
  quoteVolume: string;
}

const EXCLUDED_LEVERAGED_SUFFIXES = ['UPUSDT', 'DOWNUSDT', 'BULLUSDT', 'BEARUSDT'];
const TICKERS_CACHE_KEY = 'https://cache.nextrate.internal/v2/market-tickers-all';

async function fetchBinance24hrWithMirror(): Promise<Binance24hrTickerRaw[]> {
  const endpoints = [
    'https://data-api.binance.vision/api/v3/ticker/24hr',
    'https://api-gcp.binance.com/api/v3/ticker/24hr',
  ];
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as Binance24hrTickerRaw[];
      if (Array.isArray(json) && json.length > 0) return json;
    } catch {
      // Try next mirror
    }
  }
  throw new Error('BINANCE_TICKERS_UNAVAILABLE');
}

marketRoutes.get('/tickers', async (c) => {
  const cache = (caches as unknown as { default?: Cache }).default;
  const cacheReq = new Request(TICKERS_CACHE_KEY, { method: 'GET' });

  if (cache) {
    const cached = await cache.match(cacheReq);
    if (cached) {
      const payload = await cached.text();
      return new Response(payload, {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          ...NO_STORE_HEADERS,
        },
      });
    }
  }

  try {
    const raw = await fetchBinance24hrWithMirror();

    const filtered: DynamicTickerItem[] = [];
    for (const row of raw) {
      const sym = row.symbol;
      if (!sym || !sym.endsWith('USDT')) continue;
      if (EXCLUDED_LEVERAGED_SUFFIXES.some((suf) => sym.endsWith(suf))) {
        continue;
      }

      const priceUsd = Number(row.lastPrice);
      const quoteVolume24h = Number(row.quoteVolume);
      if (!Number.isFinite(priceUsd) || priceUsd <= 0) continue;
      if (!Number.isFinite(quoteVolume24h) || quoteVolume24h <= 0) continue;

      const code = sym.slice(0, -4);
      if (!code) continue;

      filtered.push({
        symbol: sym,
        code,
        name: resolveCryptoName(code),
        priceUsd,
        change24hPercent: Number(row.priceChangePercent) || 0,
        high24h: Number(row.highPrice) || priceUsd,
        low24h: Number(row.lowPrice) || priceUsd,
        volume24h: Number(row.volume) || 0,
        quoteVolume24h,
      });
    }

    filtered.sort((a, b) => b.quoteVolume24h - a.quoteVolume24h);

    const payload = {
      source: 'binance' as const,
      count: filtered.length,
      fetchedAt: Date.now(),
      tickers: filtered,
    };

    if (cache && filtered.length > 0) {
      await cache.put(
        cacheReq,
        new Response(JSON.stringify(payload), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=10',
          },
        }),
      );
    }

    return c.json(payload, 200, NO_STORE_HEADERS);
  } catch {
    // Fallback to Coinbase spot prices for major pairs if Binance Vision is unreachable
    const fallbackItems: DynamicTickerItem[] = [];
    await Promise.allSettled(
      DEFAULT_CRYPTO_PAIRS.filter((p) => p.coinbaseProductId).map(async (p) => {
        const res = await fetch(
          `https://api.exchange.coinbase.com/products/${encodeURIComponent(p.coinbaseProductId!)}/stats`,
          {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'NextRateAI/2.0',
            },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (!res.ok) return;
        const stats = (await res.json()) as {
          open?: string;
          high?: string;
          low?: string;
          last?: string;
          volume?: string;
        };
        const last = Number(stats.last);
        const open = Number(stats.open);
        if (!Number.isFinite(last) || last <= 0) return;
        const pct = open > 0 ? ((last - open) / open) * 100 : 0;
        const vol = Number(stats.volume) || 0;
        fallbackItems.push({
          symbol: p.symbol,
          code: p.base,
          name: p.name,
          priceUsd: last,
          change24hPercent: pct,
          high24h: Number(stats.high) || last,
          low24h: Number(stats.low) || last,
          volume24h: vol,
          quoteVolume24h: vol * last,
        });
      }),
    );

    return c.json(
      {
        source: fallbackItems.length > 0 ? ('coinbase' as const) : ('fallback' as const),
        count: fallbackItems.length,
        fetchedAt: Date.now(),
        tickers: fallbackItems,
      },
      200,
      NO_STORE_HEADERS,
    );
  }
});
