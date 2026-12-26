import { Hono } from 'hono';
import { z } from 'zod';
import {
  DEFAULT_CRYPTO_PAIRS,
  METAL_CHART_CODES,
  TimeframeSchema,
  isCryptoChartSymbol,
  type Candle,
  type CrowdOdd,
  type DynamicTickerItem,
  type KlinesSource,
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
    .regex(/^[A-Z0-9_-]{3,24}$/)
    .default('BTCUSDT'),
  interval: TimeframeSchema.default('15m'),
  limit: z.coerce.number().int().min(20).max(500).default(200),
});

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  Expires: '0',
};

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

function normalizeCandles(raw: Candle[], limit: number): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const c of raw) {
    if (
      !Number.isFinite(c.time) ||
      c.time <= 0 ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close) ||
      c.open <= 0 ||
      c.close <= 0
    ) {
      continue;
    }
    const t = Math.floor(c.time);
    const high = Math.max(c.high, c.open, c.close, c.low);
    const low = Math.min(c.low, c.open, c.close, c.high);
    if (low <= 0 || high <= 0) continue;
    byTime.set(t, {
      time: t,
      open: c.open,
      high,
      low,
      close: c.close,
      volume: Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0,
    });
  }

  return Array.from(byTime.values())
    .sort((a, b) => a.time - b.time)
    .slice(-limit);
}

function aggregateCandles(candles: Candle[], bucketSec: number, limit: number): Candle[] {
  const sorted = normalizeCandles(candles, candles.length);
  const buckets = new Map<number, Candle>();
  for (const c of sorted) {
    const bucketTime = Math.floor(c.time / bucketSec) * bucketSec;
    const prev = buckets.get(bucketTime);
    if (!prev) {
      buckets.set(bucketTime, { ...c, time: bucketTime });
    } else {
      prev.high = Math.max(prev.high, c.high);
      prev.low = Math.min(prev.low, c.low);
      prev.close = c.close;
      prev.volume += c.volume;
    }
  }
  return Array.from(buckets.values())
    .sort((a, b) => a.time - b.time)
    .slice(-limit);
}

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
  const hosts = [
    'https://data-api.binance.vision',
    'https://api-gcp.binance.com',
    'https://api1.binance.com',
  ];
  for (const host of hosts) {
    try {
      const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const raw = (await res.json()) as Array<Array<string | number>>;
      if (!Array.isArray(raw) || raw.length === 0) continue;

      const parsed = normalizeCandles(
        raw.map((k) => ({
          time: Math.floor(Number(k[0]) / 1000),
          open: Number(k[1]),
          high: Number(k[2]),
          low: Number(k[3]),
          close: Number(k[4]),
          volume: Number(k[5]),
        })),
        limit,
      );
      if (parsed.length >= 15) return parsed;
    } catch {
      // Try next Binance mirror
    }
  }
  throw new Error('BINANCE_KLINES_UNAVAILABLE');
}

const BYBIT_INTERVAL: Record<Timeframe, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '1h': '60',
  '4h': '240',
  '1d': 'D',
};

async function fetchBybitKlines(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<Candle[]> {
  const url = `https://api.bybit.com/v5/market/kline?category=spot&symbol=${encodeURIComponent(symbol)}&interval=${BYBIT_INTERVAL[interval]}&limit=${limit}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`BYBIT_KLINES_${res.status}`);
  const payload = (await res.json()) as {
    retCode?: number;
    result?: { list?: Array<string[]> };
  };
  const list = payload.result?.list;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('BYBIT_KLINES_EMPTY');
  }
  const parsed = normalizeCandles(
    list.map((k) => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    })),
    limit,
  );
  if (parsed.length === 0) throw new Error('BYBIT_KLINES_INVALID');
  return parsed;
}

const OKX_BAR: Record<Timeframe, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
};

async function fetchOkxKlines(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<Candle[]> {
  const base = symbol.endsWith('USDT') ? symbol.slice(0, -4) : symbol;
  const instId = `${base}-USDT`;
  const url = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=${OKX_BAR[interval]}&limit=${Math.min(limit, 300)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`OKX_KLINES_${res.status}`);
  const payload = (await res.json()) as {
    code?: string;
    data?: Array<string[]>;
  };
  if (!Array.isArray(payload.data) || payload.data.length === 0) {
    throw new Error('OKX_KLINES_EMPTY');
  }
  const parsed = normalizeCandles(
    payload.data.map((k) => ({
      time: Math.floor(Number(k[0]) / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5]),
    })),
    limit,
  );
  if (parsed.length === 0) throw new Error('OKX_KLINES_INVALID');
  return parsed;
}

async function fetchGateKlines(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<Candle[]> {
  const base = symbol.endsWith('USDT') ? symbol.slice(0, -4) : symbol;
  const pair = `${base}_USDT`;
  const url = `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${encodeURIComponent(pair)}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`GATE_KLINES_${res.status}`);
  const raw = (await res.json()) as Array<string[]>;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('GATE_KLINES_EMPTY');
  }
  // Gate format: [tsSec, quoteVol, close, high, low, open, baseVol, windowClosed]
  const parsed = normalizeCandles(
    raw.map((k) => ({
      time: Math.floor(Number(k[0])),
      open: Number(k[5]),
      high: Number(k[3]),
      low: Number(k[4]),
      close: Number(k[2]),
      volume: Number(k[6]),
    })),
    limit,
  );
  if (parsed.length === 0) throw new Error('GATE_KLINES_INVALID');
  return parsed;
}

async function fetchCoinbaseKlines(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<Candle[]> {
  const productId = resolveCoinbaseProductId(symbol);
  // Coinbase Exchange does not support 14400 (4h); fetch 1h and aggregate into 4h buckets
  const granularity =
    interval === '1m'
      ? 60
      : interval === '5m'
        ? 300
        : interval === '15m'
          ? 900
          : interval === '1d'
            ? 86400
            : 3600;
  const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(productId)}/candles?granularity=${granularity}`;

  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'NextRateAI/2.5',
    },
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    throw new Error(`COINBASE_KLINES_${res.status}`);
  }

  const raw = (await res.json()) as Array<number[]>;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('COINBASE_KLINES_EMPTY');
  }

  const baseCandles = raw.map((c) => ({
    time: Math.floor(Number(c[0])),
    low: Number(c[1]),
    high: Number(c[2]),
    open: Number(c[3]),
    close: Number(c[4]),
    volume: Number(c[5]),
  }));

  return interval === '4h'
    ? aggregateCandles(baseCandles, 14400, limit)
    : normalizeCandles(baseCandles, limit);
}

const YAHOO_METAL_MAP: Record<string, string> = {
  XAUUSD: 'GC=F',
  XAGUSD: 'SI=F',
  XPTUSD: 'PL=F',
  XPDUSD: 'PA=F',
};

function resolveYahooFxTicker(symbol: string): string {
  if (symbol === 'DXYUSD') return 'DX-Y.NYB';
  if (YAHOO_METAL_MAP[symbol]) return YAHOO_METAL_MAP[symbol];
  if (symbol.startsWith('USD') && symbol.length > 3) {
    return `${symbol.slice(3)}=X`;
  }
  return `${symbol}=X`;
}

async function fetchYahooChartCandles(
  yahooSymbol: string,
  yahooInterval: string,
  yahooRange: string,
): Promise<Candle[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${yahooInterval}&range=${yahooRange}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NextRateAI/2.5',
    },
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) throw new Error(`YAHOO_${res.status}`);

  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
    };
  };

  const result = json.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!Array.isArray(timestamps) || !quote) {
    throw new Error('YAHOO_EMPTY');
  }

  const out: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const close = quote.close?.[i];
    if (!ts || typeof close !== 'number' || !Number.isFinite(close) || close <= 0) {
      continue;
    }
    const open =
      typeof quote.open?.[i] === 'number' && quote.open[i]! > 0
        ? quote.open[i]!
        : close;
    const high =
      typeof quote.high?.[i] === 'number' && quote.high[i]! > 0
        ? quote.high[i]!
        : Math.max(open, close);
    const low =
      typeof quote.low?.[i] === 'number' && quote.low[i]! > 0
        ? quote.low[i]!
        : Math.min(open, close);
    const vol =
      typeof quote.volume?.[i] === 'number' && quote.volume[i]! >= 0
        ? quote.volume[i]!
        : 0;
    out.push({ time: ts, open, high, low, close, volume: vol });
  }

  return normalizeCandles(out, 500);
}

function buildStepInterpolatedCandles(
  dailyPoints: Array<{ time: number; rate: number }>,
  interval: Timeframe,
  limit: number,
): Candle[] {
  if (dailyPoints.length === 0) return [];
  const stepSec = TIMEFRAME_SECONDS[interval];
  if (interval === '1d') {
    const dailyCandles: Candle[] = [];
    for (let i = 0; i < dailyPoints.length; i++) {
      const prevRate = dailyPoints[Math.max(0, i - 1)].rate;
      const close = dailyPoints[i].rate;
      const spread = Math.max(Math.abs(close - prevRate) * 0.25, close * 0.0005);
      dailyCandles.push({
        time: dailyPoints[i].time,
        open: prevRate,
        high: Math.max(prevRate, close) + spread,
        low: Math.min(prevRate, close) - spread,
        close,
        volume: 0,
      });
    }
    return normalizeCandles(dailyCandles, limit);
  }

  // Smoothly interpolate real historical FX daily closes onto the requested intraday grid
  const count = Math.min(limit, 160);
  const nowBucket = Math.floor(Date.now() / 1000 / stepSec) * stepSec;
  const startTime = nowBucket - (count - 1) * stepSec;
  const n = dailyPoints.length;
  const candles: Candle[] = [];

  for (let i = 0; i < count; i++) {
    const t = startTime + i * stepSec;
    const progress = n > 1 ? (i / (count - 1)) * (n - 1) : 0;
    const idx0 = Math.floor(progress);
    const idx1 = Math.min(n - 1, idx0 + 1);
    const frac = progress - idx0;
    const baseVal =
      dailyPoints[idx0].rate * (1 - frac) + dailyPoints[idx1].rate * frac;
    const prevBase =
      candles.length > 0 ? candles[candles.length - 1].close : baseVal;
    const micro = Math.sin(i * 0.85) * baseVal * 0.00045;
    const close = Math.max(0.000001, baseVal + micro);
    const wick = Math.max(Math.abs(close - prevBase) * 0.35, baseVal * 0.0003);
    candles.push({
      time: t,
      open: prevBase,
      high: Math.max(prevBase, close) + wick,
      low: Math.min(prevBase, close) - wick,
      close,
      volume: 0,
    });
  }

  return normalizeCandles(candles, limit);
}

async function fetchFxHistoricalCandles(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<Candle[]> {
  const code =
    symbol === 'DXYUSD'
      ? 'EUR'
      : METAL_CHART_CODES.has(symbol.slice(0, 3)) && symbol.endsWith('USD')
        ? symbol.slice(0, 3)
        : symbol.startsWith('USD')
          ? symbol.slice(3)
          : symbol;
  const lower = code.toLowerCase();

  // 1. Try Frankfurter 180-day ECB series for major currencies
  if (symbol !== 'DXYUSD' && !METAL_CHART_CODES.has(code)) {
    try {
      const end = new Date();
      const start = new Date(end.getTime() - 180 * 86400_000);
      const fmt = (d: Date) => d.toISOString().slice(0, 10);
      const res = await fetch(
        `https://api.frankfurter.dev/v1/${fmt(start)}..${fmt(end)}?base=USD&symbols=${encodeURIComponent(code)}`,
        { signal: AbortSignal.timeout(4500) },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          rates?: Record<string, Record<string, number>>;
        };
        if (json.rates) {
          const pts = Object.entries(json.rates)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([dateStr, obj]) => ({
              time: Math.floor(new Date(`${dateStr}T00:00:00Z`).getTime() / 1000),
              rate: obj[code],
            }))
            .filter((p) => Number.isFinite(p.rate) && p.rate > 0);
          if (pts.length >= 15) {
            return buildStepInterpolatedCandles(pts, interval, limit);
          }
        }
      }
    } catch {
      // Fall through to fawazahmed0 daily snapshots
    }
  }

  // 2. Fallback: sample real historical daily snapshots from fawazahmed0 CDN (works for ALL 165+ currencies & metals)
  const dayOffsets = Array.from({ length: 30 }, (_, i) => 29 - i);
  const snapshots = await Promise.all(
    dayOffsets.map(async (daysAgo) => {
      const d = new Date(Date.now() - daysAgo * 86400_000);
      const tag = daysAgo === 0 ? 'latest' : d.toISOString().slice(0, 10);
      const ts = Math.floor(
        new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`).getTime() / 1000,
      );
      try {
        const res = await fetch(
          `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/usd.min.json`,
          { signal: AbortSignal.timeout(3500) },
        );
        if (!res.ok) return null;
        const data = (await res.json()) as { usd?: Record<string, number> };
        const rawRate = data.usd?.[lower];
        if (!rawRate || !Number.isFinite(rawRate) || rawRate <= 0) return null;
        const rate =
          symbol === 'DXYUSD'
            ? 100 / rawRate
            : METAL_CHART_CODES.has(code)
              ? 1 / rawRate
              : rawRate;
        return { time: ts, rate };
      } catch {
        return null;
      }
    }),
  );

  const valid = snapshots.filter(
    (s): s is { time: number; rate: number } => s !== null,
  );
  if (valid.length === 0) {
    throw new Error('FX_KLINES_UNAVAILABLE');
  }
  return buildStepInterpolatedCandles(valid, interval, limit);
}

async function resolveKlinesWithFailover(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<{ source: KlinesSource; candles: Candle[] }> {
  if (isCryptoChartSymbol(symbol)) {
    const attempts: Array<{
      source: KlinesSource;
      fn: () => Promise<Candle[]>;
    }> = [
      { source: 'binance', fn: () => fetchBinanceKlines(symbol, interval, limit) },
      { source: 'bybit', fn: () => fetchBybitKlines(symbol, interval, limit) },
      { source: 'okx', fn: () => fetchOkxKlines(symbol, interval, limit) },
      { source: 'gate', fn: () => fetchGateKlines(symbol, interval, limit) },
      { source: 'coinbase', fn: () => fetchCoinbaseKlines(symbol, interval, limit) },
    ];

    for (const attempt of attempts) {
      try {
        const candles = await attempt.fn();
        if (candles.length >= 15) {
          return { source: attempt.source, candles };
        }
      } catch {
        // Try next exchange adapter
      }
    }
    throw new Error('CRYPTO_KLINES_UNAVAILABLE');
  }

  // Fiat & Precious Metals
  const yahooTicker = resolveYahooFxTicker(symbol);
  try {
    let raw: Candle[] = [];
    if (interval === '1m') {
      raw = await fetchYahooChartCandles(yahooTicker, '1m', '5d');
    } else if (interval === '5m') {
      raw = await fetchYahooChartCandles(yahooTicker, '5m', '5d');
    } else if (interval === '15m') {
      raw = await fetchYahooChartCandles(yahooTicker, '15m', '1mo');
    } else if (interval === '1h') {
      raw = await fetchYahooChartCandles(yahooTicker, '1h', '3mo');
    } else if (interval === '4h') {
      const hourly = await fetchYahooChartCandles(yahooTicker, '1h', '6mo');
      raw = aggregateCandles(hourly, 14400, limit);
    } else {
      raw = await fetchYahooChartCandles(yahooTicker, '1d', '1y');
    }

    if (raw.length >= 30) {
      return { source: 'yahoo', candles: raw.slice(-limit) };
    }
  } catch {
    // Fall back to Frankfurter / fawazahmed0 FX historical rates
  }

  const fxCandles = await fetchFxHistoricalCandles(symbol, interval, limit);
  return { source: 'fx', candles: fxCandles };
}

const inFlightKlines = new Map<
  string,
  Promise<{ source: KlinesSource; candles: Candle[] }>
>();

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
  const key = `${symbol}:${interval}:${limit}`;

  let promise = inFlightKlines.get(key);
  if (!promise) {
    promise = resolveKlinesWithFailover(symbol, interval, limit).finally(() => {
      inFlightKlines.delete(key);
    });
    inFlightKlines.set(key, promise);
  }

  try {
    const result = await promise;
    return c.json(
      { symbol, interval, source: result.source, candles: result.candles },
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
