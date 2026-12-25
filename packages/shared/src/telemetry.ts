import { z } from 'zod';
import { TimeframeSchema } from './market.js';

export const MarketRegimeSchema = z.enum([
  'Trending Up',
  'Trending Down',
  'Range / Choppy',
  'Extreme Volatility',
]);
export type MarketRegime = z.infer<typeof MarketRegimeSchema>;

export const QuantTelemetrySchema = z.object({
  symbol: z.string(),
  timeframe: TimeframeSchema,
  price: z.number().nonnegative(),
  candleCount: z.number().int().nonnegative(),
  computedAt: z.number().int(),
  ema20: z.number().nullable(),
  ema50: z.number().nullable(),
  emaStack: z.enum(['Bullish', 'Bearish', 'Mixed']),
  superTrend: z.object({
    value: z.number().nullable(),
    direction: z.enum(['up', 'down', 'neutral']),
  }),
  rsi14: z.number().min(0).max(100).nullable(),
  rsiZone: z.enum(['Overbought', 'Oversold', 'Neutral']),
  macd: z.object({
    macd: z.number().nullable(),
    signal: z.number().nullable(),
    histogram: z.number().nullable(),
    momentum: z.enum(['Bullish', 'Bearish', 'Neutral']),
  }),
  bollinger: z.object({
    upper: z.number().nullable(),
    middle: z.number().nullable(),
    lower: z.number().nullable(),
    bandwidthPercent: z.number().nullable(),
    percentB: z.number().nullable(),
  }),
  atr14: z.number().nullable(),
  atrPercent: z.number().nullable(),
  regime: MarketRegimeSchema,
  recentHigh: z.number().nullable(),
  recentLow: z.number().nullable(),
});
export type QuantTelemetry = z.infer<typeof QuantTelemetrySchema>;
