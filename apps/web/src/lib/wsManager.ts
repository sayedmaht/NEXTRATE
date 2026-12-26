import {
  DEFAULT_CRYPTO_PAIRS,
  type Candle,
  type DynamicTickerItem,
  type Ticker,
  type Timeframe,
} from '@nextrate/shared';

export type ConnectionState = 'live' | 'failover' | 'reconnecting';

export interface ConnectionTelemetry {
  state: ConnectionState;
  provider: 'binance' | 'coinbase' | 'none';
  latencyMs: number | null;
  lastTickAt: number | null;
  reconnectAttempts: number;
}

type TickerListener = (tickers: Record<string, Ticker>) => void;
type CandleListener = (symbol: string, interval: Timeframe, candle: Candle) => void;
type TelemetryListener = (telemetry: ConnectionTelemetry) => void;

interface BinanceMiniTickerData {
  s: string;
  c: string;
  o: string;
  h: string;
  l: string;
  v: string;
  q: string;
}

interface BinanceKlinePayload {
  s: string;
  k: {
    t: number;
    i: string;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
  };
}

interface CoinbaseTickerMessage {
  type: string;
  product_id?: string;
  price?: string;
  open_24h?: string;
  high_24h?: string;
  low_24h?: string;
  volume_24h?: string;
}

const COINBASE_TO_BINANCE_SYMBOL = new Map<string, string>(
  DEFAULT_CRYPTO_PAIRS.filter((p) => p.coinbaseProductId).map((p) => [
    p.coinbaseProductId!,
    p.symbol,
  ]),
);

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

const EXCLUDED_LEVERAGED_SUFFIXES = ['UPUSDT', 'DOWNUSDT', 'BULLUSDT', 'BEARUSDT'];
const TICKER_FLUSH_INTERVAL_MS = 250;

export class MarketStreamManager {
  private ws: WebSocket | null = null;
  private tickers: Record<string, Ticker> = {};
  private activeSymbol = 'BTCUSDT';
  private activeInterval: Timeframe = '15m';
  private provider: 'binance' | 'coinbase' = 'binance';
  private state: ConnectionState = 'reconnecting';
  private latencyMs: number | null = null;
  private lastTickAt: number | null = null;
  private connectStartedAt = 0;
  private reconnectAttempts = 0;
  private consecutiveBinanceFailures = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private dirtyTickers = false;
  private disposed = false;

  private tickerListeners = new Set<TickerListener>();
  private candleListeners = new Set<CandleListener>();
  private telemetryListeners = new Set<TelemetryListener>();
  private lastCandles = new Map<string, Candle>();

  start(): void {
    this.disposed = false;
    this.connect();
    this.startWatchdog();
  }

  stop(): void {
    this.disposed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.reconnectTimer = null;
    this.watchdogTimer = null;
    this.flushTimer = null;
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }

  seedTickers(items: DynamicTickerItem[]): void {
    const now = Date.now();
    for (const item of items) {
      if (!this.tickers[item.symbol]) {
        const open =
          item.change24hPercent > -99
            ? item.priceUsd / (1 + item.change24hPercent / 100)
            : item.priceUsd;
        this.tickers[item.symbol] = {
          symbol: item.symbol,
          price: item.priceUsd,
          change24h: item.priceUsd - open,
          changePercent24h: item.change24hPercent,
          high24h: item.high24h,
          low24h: item.low24h,
          volume24h: item.volume24h,
          quoteVolume24h: item.quoteVolume24h,
          source: 'rest',
          updatedAt: now,
        };
      }
    }
    this.emitTickersNow();
  }

  setChartSubscription(symbol: string, interval: Timeframe): void {
    const normalized = symbol.toUpperCase();
    if (this.activeSymbol === normalized && this.activeInterval === interval) {
      return;
    }
    const prevStream = this.activeSymbol.endsWith('USDT')
      ? `${this.activeSymbol.toLowerCase()}@kline_${this.activeInterval}`
      : null;
    this.activeSymbol = normalized;
    this.activeInterval = interval;

    if (!normalized.endsWith('USDT')) {
      return;
    }

    const nextStream = `${normalized.toLowerCase()}@kline_${interval}`;
    if (
      this.provider === 'binance' &&
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      !this.disposed
    ) {
      try {
        if (prevStream) {
          this.ws.send(
            JSON.stringify({ method: 'UNSUBSCRIBE', params: [prevStream], id: 1 }),
          );
        }
        this.ws.send(
          JSON.stringify({ method: 'SUBSCRIBE', params: [nextStream], id: 2 }),
        );
        return;
      } catch {
        // Fall through to reconnect if send fails
      }
    }

    if (this.provider === 'binance' && !this.disposed) {
      this.reconnectNow();
    }
  }

  seedCandle(symbol: string, interval: Timeframe, candle: Candle): void {
    this.lastCandles.set(`${symbol.toUpperCase()}:${interval}`, candle);
  }

  getTickersSnapshot(): Record<string, Ticker> {
    return { ...this.tickers };
  }

  getTelemetry(): ConnectionTelemetry {
    return {
      state: this.state,
      provider: this.ws ? this.provider : 'none',
      latencyMs: this.latencyMs,
      lastTickAt: this.lastTickAt,
      reconnectAttempts: this.reconnectAttempts,
    };
  }

  subscribeTickers(listener: TickerListener): () => void {
    this.tickerListeners.add(listener);
    listener(this.getTickersSnapshot());
    return () => this.tickerListeners.delete(listener);
  }

  subscribeCandles(listener: CandleListener): () => void {
    this.candleListeners.add(listener);
    return () => this.candleListeners.delete(listener);
  }

  subscribeTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    listener(this.getTelemetry());
    return () => this.telemetryListeners.delete(listener);
  }

  private emitTickersNow(): void {
    this.dirtyTickers = false;
    const snap = this.getTickersSnapshot();
    for (const fn of this.tickerListeners) fn(snap);
  }

  private scheduleTickerFlush(): void {
    this.dirtyTickers = true;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      if (this.dirtyTickers && !this.disposed) {
        this.emitTickersNow();
      }
    }, TICKER_FLUSH_INTERVAL_MS);
  }

  private emitTelemetry(): void {
    const t = this.getTelemetry();
    for (const fn of this.telemetryListeners) fn(t);
  }

  private startWatchdog(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      if (this.disposed) return;
      const now = Date.now();
      const stale =
        this.lastTickAt !== null && now - this.lastTickAt > 6000;
      const neverTicked =
        this.lastTickAt === null &&
        this.connectStartedAt > 0 &&
        now - this.connectStartedAt > 6000;

      if (stale || neverTicked) {
        if (this.provider === 'binance') {
          this.consecutiveBinanceFailures += 1;
          this.provider = 'coinbase';
          this.state = 'failover';
          this.emitTelemetry();
          this.reconnectNow();
        } else {
          this.state = 'reconnecting';
          this.emitTelemetry();
          this.reconnectNow();
        }
      }
    }, 2000);
  }

  private reconnectNow(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.connect();
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    this.reconnectAttempts += 1;

    if (this.provider === 'binance') {
      this.consecutiveBinanceFailures += 1;
      if (this.consecutiveBinanceFailures >= 2) {
        this.provider = 'coinbase';
        this.state = 'failover';
      } else {
        this.state = 'reconnecting';
      }
    } else {
      if (this.reconnectAttempts % 4 === 0) {
        this.provider = 'binance';
      }
      this.state = 'reconnecting';
    }

    this.emitTelemetry();
    const delay = Math.min(
      15000,
      1000 * Math.pow(2, Math.min(this.reconnectAttempts - 1, 4)),
    );
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private connect(): void {
    if (this.disposed) return;
    this.connectStartedAt = Date.now();

    if (this.provider === 'binance') {
      this.connectBinance();
    } else {
      this.connectCoinbase();
    }
  }

  private ingestMiniTicker(d: BinanceMiniTickerData, now: number): void {
    if (
      !d.s ||
      !d.s.endsWith('USDT') ||
      EXCLUDED_LEVERAGED_SUFFIXES.some((suf) => d.s.endsWith(suf))
    ) {
      return;
    }
    const price = Number(d.c);
    const open = Number(d.o);
    if (!Number.isFinite(price) || price <= 0) return;

    const change24h = open > 0 ? price - open : 0;
    const changePercent24h = open > 0 ? (change24h / open) * 100 : 0;

    this.tickers[d.s] = {
      symbol: d.s,
      price,
      change24h,
      changePercent24h,
      high24h: Number(d.h) || price,
      low24h: Number(d.l) || price,
      volume24h: Number(d.v) || 0,
      quoteVolume24h: Number(d.q) || 0,
      source: 'binance',
      updatedAt: now,
    };
  }

  private connectBinance(): void {
    const activeKlineStream = this.activeSymbol.endsWith('USDT')
      ? `/${this.activeSymbol.toLowerCase()}@kline_${this.activeInterval}`
      : '';
    const url = `wss://data-stream.binance.vision:443/stream?streams=!miniTicker@arr${activeKlineStream}`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) return;
        this.latencyMs = Math.max(12, Date.now() - this.connectStartedAt);
        this.reconnectAttempts = 0;
        this.consecutiveBinanceFailures = 0;
        this.state = 'live';
        this.emitTelemetry();
      };

      ws.onmessage = (event) => {
        const now = Date.now();
        this.lastTickAt = now;
        if (this.state !== 'live') {
          this.state = 'live';
          this.emitTelemetry();
        }

        try {
          const msg = JSON.parse(event.data as string) as {
            stream?: string;
            data?: unknown;
          };
          if (!msg.stream || !msg.data) return;

          if (msg.stream === '!miniTicker@arr' && Array.isArray(msg.data)) {
            const arr = msg.data as BinanceMiniTickerData[];
            for (const d of arr) {
              this.ingestMiniTicker(d, now);
            }
            this.scheduleTickerFlush();
          } else if (msg.stream.includes('@kline_')) {
            const payload = msg.data as BinanceKlinePayload;
            const k = payload.k;
            const candle: Candle = {
              time: Math.floor(k.t / 1000),
              open: Number(k.o),
              high: Number(k.h),
              low: Number(k.l),
              close: Number(k.c),
              volume: Number(k.v),
            };
            if (candle.close > 0) {
              const interval = k.i as Timeframe;
              this.lastCandles.set(`${payload.s}:${interval}`, candle);
              for (const fn of this.candleListeners) {
                fn(payload.s, interval, candle);
              }
            }
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        ws.close();
      };

      ws.onclose = () => {
        if (!this.disposed) this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private connectCoinbase(): void {
    const productIds = Array.from(COINBASE_TO_BINANCE_SYMBOL.keys());
    const url = 'wss://ws-feed.exchange.coinbase.com';

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) return;
        this.latencyMs = Math.max(18, Date.now() - this.connectStartedAt);
        this.reconnectAttempts = 0;
        this.state = 'failover';
        this.emitTelemetry();

        ws.send(
          JSON.stringify({
            type: 'subscribe',
            product_ids: productIds,
            channels: ['ticker'],
          }),
        );
      };

      ws.onmessage = (event) => {
        const now = Date.now();
        this.lastTickAt = now;

        try {
          const msg = JSON.parse(event.data as string) as CoinbaseTickerMessage;
          if (msg.type !== 'ticker' || !msg.product_id || !msg.price) return;

          const binanceSymbol = COINBASE_TO_BINANCE_SYMBOL.get(msg.product_id);
          if (!binanceSymbol) return;

          const price = Number(msg.price);
          const open = Number(msg.open_24h ?? msg.price);
          if (!Number.isFinite(price) || price <= 0) return;

          const change24h = open > 0 ? price - open : 0;
          const changePercent24h = open > 0 ? (change24h / open) * 100 : 0;

          this.tickers[binanceSymbol] = {
            symbol: binanceSymbol,
            price,
            change24h,
            changePercent24h,
            high24h: Number(msg.high_24h) || price,
            low24h: Number(msg.low_24h) || price,
            volume24h: Number(msg.volume_24h) || 0,
            source: 'coinbase',
            updatedAt: now,
          };
          this.scheduleTickerFlush();

          if (binanceSymbol === this.activeSymbol) {
            const bucketSec = TIMEFRAME_SECONDS[this.activeInterval];
            const candleTime = Math.floor(now / 1000 / bucketSec) * bucketSec;
            const key = `${binanceSymbol}:${this.activeInterval}`;
            const prev = this.lastCandles.get(key);
            const updated: Candle =
              prev && prev.time === candleTime
                ? {
                    time: candleTime,
                    open: prev.open,
                    high: Math.max(prev.high, price),
                    low: Math.min(prev.low, price),
                    close: price,
                    volume: prev.volume,
                  }
                : {
                    time: candleTime,
                    open: prev ? prev.close : price,
                    high: price,
                    low: price,
                    close: price,
                    volume: 0,
                  };
            this.lastCandles.set(key, updated);
            for (const fn of this.candleListeners) {
              fn(binanceSymbol, this.activeInterval, updated);
            }
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        ws.close();
      };

      ws.onclose = () => {
        if (!this.disposed) this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }
}

export const marketStream = new MarketStreamManager();
