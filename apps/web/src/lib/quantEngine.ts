import {
  FasterATR,
  FasterBollingerBands,
  FasterEMA,
  FasterMACD,
  FasterRSI,
} from 'trading-signals';
import type {
  Candle,
  MarketRegime,
  QuantTelemetry,
  Timeframe,
} from '@nextrate/shared';

function roundOpt(val: number | null, decimals = 4): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function computeSuperTrend(
  candles: Candle[],
  period = 10,
  multiplier = 3,
): { value: number | null; direction: 'up' | 'down' | 'neutral' } {
  if (candles.length < period + 2) {
    return { value: null, direction: 'neutral' };
  }

  const atr = new FasterATR(period);
  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevClose = candles[0].close;
  let direction: 'up' | 'down' = 'up';
  let superTrend = 0;
  let initialized = false;

  for (const c of candles) {
    const atrVal = atr.add({ high: c.high, low: c.low, close: c.close });
    if (atrVal === null) {
      prevClose = c.close;
      continue;
    }

    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + multiplier * atrVal;
    const basicLower = hl2 - multiplier * atrVal;

    if (!initialized) {
      prevFinalUpper = basicUpper;
      prevFinalLower = basicLower;
      direction = c.close >= hl2 ? 'up' : 'down';
      superTrend = direction === 'up' ? prevFinalLower : prevFinalUpper;
      initialized = true;
      prevClose = c.close;
      continue;
    }

    const finalUpper =
      basicUpper < prevFinalUpper || prevClose > prevFinalUpper
        ? basicUpper
        : prevFinalUpper;
    const finalLower =
      basicLower > prevFinalLower || prevClose < prevFinalLower
        ? basicLower
        : prevFinalLower;

    if (direction === 'up' && c.close < finalLower) {
      direction = 'down';
    } else if (direction === 'down' && c.close > finalUpper) {
      direction = 'up';
    }

    superTrend = direction === 'up' ? finalLower : finalUpper;
    prevFinalUpper = finalUpper;
    prevFinalLower = finalLower;
    prevClose = c.close;
  }

  return initialized
    ? { value: roundOpt(superTrend, 4), direction }
    : { value: null, direction: 'neutral' };
}

export function computeQuantTelemetry(
  symbol: string,
  timeframe: Timeframe,
  candles: Candle[],
): QuantTelemetry {
  const latestCandle = candles[candles.length - 1];
  const price = latestCandle?.close ?? 0;

  const ema20 = new FasterEMA(20);
  const ema50 = new FasterEMA(50);
  const rsi14 = new FasterRSI(14);
  const macd = new FasterMACD(
    new FasterEMA(12),
    new FasterEMA(26),
    new FasterEMA(9),
  );
  const bb = new FasterBollingerBands(20, 2);
  const atr14 = new FasterATR(14);

  let lastEma20: number | null = null;
  let lastEma50: number | null = null;
  let lastRsi: number | null = null;
  let lastMacd: { macd: number; signal: number; histogram: number } | null =
    null;
  let lastBb: { upper: number; middle: number; lower: number } | null = null;
  let lastAtr: number | null = null;

  for (const c of candles) {
    lastEma20 = ema20.add(c.close);
    lastEma50 = ema50.add(c.close);
    lastRsi = rsi14.add(c.close);
    lastMacd = macd.add(c.close);
    lastBb = bb.add(c.close);
    lastAtr = atr14.add({ high: c.high, low: c.low, close: c.close });
  }

  const ema20Val = candles.length >= 20 ? roundOpt(lastEma20, 4) : null;
  const ema50Val = candles.length >= 50 ? roundOpt(lastEma50, 4) : null;

  let emaStack: 'Bullish' | 'Bearish' | 'Mixed' = 'Mixed';
  if (ema20Val !== null && ema50Val !== null && price > 0) {
    if (price > ema20Val && ema20Val > ema50Val) emaStack = 'Bullish';
    else if (price < ema20Val && ema20Val < ema50Val) emaStack = 'Bearish';
  }

  const rsiVal = lastRsi !== null ? roundOpt(lastRsi, 2) : null;
  const rsiZone: 'Overbought' | 'Oversold' | 'Neutral' =
    rsiVal === null
      ? 'Neutral'
      : rsiVal >= 70
        ? 'Overbought'
        : rsiVal <= 30
          ? 'Oversold'
          : 'Neutral';

  const macdMomentum: 'Bullish' | 'Bearish' | 'Neutral' =
    lastMacd === null
      ? 'Neutral'
      : lastMacd.histogram > 0
        ? 'Bullish'
        : lastMacd.histogram < 0
          ? 'Bearish'
          : 'Neutral';

  const atrVal = lastAtr !== null ? roundOpt(lastAtr, 4) : null;
  const atrPercent =
    atrVal !== null && price > 0 ? roundOpt((atrVal / price) * 100, 2) : null;

  const bbBandwidth =
    lastBb && lastBb.middle > 0
      ? roundOpt(((lastBb.upper - lastBb.lower) / lastBb.middle) * 100, 2)
      : null;
  const bbPercentB =
    lastBb && lastBb.upper - lastBb.lower > 0
      ? roundOpt((price - lastBb.lower) / (lastBb.upper - lastBb.lower), 3)
      : null;

  const superTrend = computeSuperTrend(candles, 10, 3);

  let regime: MarketRegime = 'Range / Choppy';
  if ((atrPercent ?? 0) >= 3.5) {
    regime = 'Extreme Volatility';
  } else if (emaStack === 'Bullish' && superTrend.direction === 'up') {
    regime = 'Trending Up';
  } else if (emaStack === 'Bearish' && superTrend.direction === 'down') {
    regime = 'Trending Down';
  }

  const lookback = candles.slice(-30);
  const recentHigh =
    lookback.length > 0 ? Math.max(...lookback.map((c) => c.high)) : null;
  const recentLow =
    lookback.length > 0 ? Math.min(...lookback.map((c) => c.low)) : null;

  return {
    symbol,
    timeframe,
    price,
    candleCount: candles.length,
    computedAt: Date.now(),
    ema20: ema20Val,
    ema50: ema50Val,
    emaStack,
    superTrend,
    rsi14: rsiVal,
    rsiZone,
    macd: {
      macd: lastMacd ? roundOpt(lastMacd.macd, 4) : null,
      signal: lastMacd ? roundOpt(lastMacd.signal, 4) : null,
      histogram: lastMacd ? roundOpt(lastMacd.histogram, 4) : null,
      momentum: macdMomentum,
    },
    bollinger: {
      upper: lastBb ? roundOpt(lastBb.upper, 4) : null,
      middle: lastBb ? roundOpt(lastBb.middle, 4) : null,
      lower: lastBb ? roundOpt(lastBb.lower, 4) : null,
      bandwidthPercent: bbBandwidth,
      percentB: bbPercentB,
    },
    atr14: atrVal,
    atrPercent,
    regime,
    recentHigh: roundOpt(recentHigh, 4),
    recentLow: roundOpt(recentLow, 4),
  };
}
