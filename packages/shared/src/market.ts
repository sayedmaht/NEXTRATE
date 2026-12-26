import { z } from 'zod';

export const AssetTypeSchema = z.enum(['crypto', 'fiat', 'metal']);
export type AssetType = z.infer<typeof AssetTypeSchema>;
export type AssetCategory = AssetType;

export const AssetCatalogItemSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  category: AssetTypeSchema,
  symbolChar: z.string(),
  countryFlag: z.string().optional(),
  priceUsd: z.number().nullable(),
  change24h: z.number().nullable(),
  volume24h: z.number().optional(),
  keywords: z.string(),
});
export type AssetCatalogItem = z.infer<typeof AssetCatalogItemSchema>;

export const DynamicTickerItemSchema = z.object({
  symbol: z.string(),
  code: z.string(),
  name: z.string(),
  priceUsd: z.number().positive(),
  change24hPercent: z.number(),
  high24h: z.number().nonnegative(),
  low24h: z.number().nonnegative(),
  volume24h: z.number().nonnegative(),
  quoteVolume24h: z.number().nonnegative(),
});
export type DynamicTickerItem = z.infer<typeof DynamicTickerItemSchema>;

export const TickersResponseSchema = z.object({
  source: z.enum(['binance', 'coinbase', 'fallback']),
  count: z.number().int().nonnegative(),
  fetchedAt: z.number().int(),
  tickers: z.array(DynamicTickerItemSchema),
});
export type TickersResponse = z.infer<typeof TickersResponseSchema>;

export const TimeframeSchema = z.enum(['1m', '5m', '15m', '1h', '4h', '1d']);
export type Timeframe = z.infer<typeof TimeframeSchema>;

export const AssetPairSchema = z.object({
  symbol: z.string().min(2),
  base: z.string().min(2),
  quote: z.string().min(2),
  name: z.string().min(1),
  assetType: AssetTypeSchema,
  wsSymbol: z.string().optional(),
  coinbaseProductId: z.string().optional(),
  decimals: z.number().int().min(0).max(8),
  isPopular: z.boolean().optional(),
});
export type AssetPair = z.infer<typeof AssetPairSchema>;

export const TickerSourceSchema = z.enum(['binance', 'coinbase', 'rest', 'synthetic']);
export type TickerSource = z.infer<typeof TickerSourceSchema>;

export const TickerSchema = z.object({
  symbol: z.string(),
  price: z.number().nonnegative(),
  change24h: z.number(),
  changePercent24h: z.number(),
  high24h: z.number().nonnegative(),
  low24h: z.number().nonnegative(),
  volume24h: z.number().nonnegative(),
  quoteVolume24h: z.number().nonnegative().optional(),
  source: TickerSourceSchema,
  updatedAt: z.number().int(),
});
export type Ticker = z.infer<typeof TickerSchema>;

export const CandleSchema = z.object({
  time: z.number().int().positive(),
  open: z.number().positive(),
  high: z.number().positive(),
  low: z.number().positive(),
  close: z.number().positive(),
  volume: z.number().nonnegative(),
});
export type Candle = z.infer<typeof CandleSchema>;

export const FiatRatesSchema = z.object({
  base: z.string(),
  date: z.string(),
  rates: z.record(z.string(), z.number().positive()),
  names: z.record(z.string(), z.string()).optional(),
  source: z.enum(['jsdelivr', 'pages.dev']),
  fetchedAt: z.number().int(),
});
export type FiatRates = z.infer<typeof FiatRatesSchema>;

export const CrowdOddSchema = z.object({
  id: z.string(),
  question: z.string(),
  slug: z.string(),
  yesPercent: z.number().min(0).max(100),
  noPercent: z.number().min(0).max(100),
  volumeUsd: z.number().nonnegative(),
  endDate: z.string().nullable(),
  url: z.string(),
});
export type CrowdOdd = z.infer<typeof CrowdOddSchema>;

export const KlinesSourceSchema = z.enum([
  'binance',
  'coinbase',
  'okx',
  'bybit',
  'gate',
  'yahoo',
  'fx',
]);
export type KlinesSource = z.infer<typeof KlinesSourceSchema>;

export const KlinesResponseSchema = z.object({
  symbol: z.string(),
  interval: TimeframeSchema,
  source: KlinesSourceSchema,
  candles: z.array(CandleSchema),
});
export type KlinesResponse = z.infer<typeof KlinesResponseSchema>;

export const METAL_CHART_CODES = new Set(['XAU', 'XAG', 'XPT', 'XPD']);

export function toChartSymbol(
  code: string,
  category?: AssetType,
): string {
  const upper = code.trim().toUpperCase();
  if (!upper) return 'BTCUSDT';
  if (upper.endsWith('USDT') && upper.length > 4) return upper;
  if (upper === 'DXYUSD') return 'DXYUSD';
  if (category === 'metal' || METAL_CHART_CODES.has(upper)) {
    return `${upper}USD`;
  }
  if (category === 'fiat') {
    return upper === 'USD' ? 'DXYUSD' : `USD${upper}`;
  }
  return `${upper}USDT`;
}

export function isCryptoChartSymbol(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  return upper.endsWith('USDT') && upper.length > 4;
}

export function chartSymbolToAssetCode(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  if (upper === 'DXYUSD') return 'USD';
  if (upper.endsWith('USDT') && upper.length > 4) return upper.slice(0, -4);
  if (upper.endsWith('USD') && METAL_CHART_CODES.has(upper.slice(0, -3))) {
    return upper.slice(0, -3);
  }
  if (upper.startsWith('USD') && upper.length > 3) {
    return upper.slice(3);
  }
  return upper;
}

export function formatChartPairLabel(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  if (upper === 'DXYUSD') return 'DXY / USD Index';
  if (upper.endsWith('USDT') && upper.length > 4) {
    return `${upper.slice(0, -4)}/USDT`;
  }
  if (upper.endsWith('USD') && METAL_CHART_CODES.has(upper.slice(0, -3))) {
    return `${upper.slice(0, -3)}/USD`;
  }
  if (upper.startsWith('USD') && upper.length > 3) {
    return `USD/${upper.slice(3)}`;
  }
  return upper;
}

export const OddsResponseSchema = z.object({
  asset: z.string(),
  odds: z.array(CrowdOddSchema),
  fetchedAt: z.number().int(),
});
export type OddsResponse = z.infer<typeof OddsResponseSchema>;

export const DEFAULT_CRYPTO_PAIRS: AssetPair[] = [
  {
    symbol: 'BTCUSDT',
    base: 'BTC',
    quote: 'USDT',
    name: 'Bitcoin',
    assetType: 'crypto',
    wsSymbol: 'btcusdt',
    coinbaseProductId: 'BTC-USD',
    decimals: 2,
    isPopular: true,
  },
  {
    symbol: 'ETHUSDT',
    base: 'ETH',
    quote: 'USDT',
    name: 'Ethereum',
    assetType: 'crypto',
    wsSymbol: 'ethusdt',
    coinbaseProductId: 'ETH-USD',
    decimals: 2,
    isPopular: true,
  },
  {
    symbol: 'SOLUSDT',
    base: 'SOL',
    quote: 'USDT',
    name: 'Solana',
    assetType: 'crypto',
    wsSymbol: 'solusdt',
    coinbaseProductId: 'SOL-USD',
    decimals: 2,
    isPopular: true,
  },
  {
    symbol: 'XRPUSDT',
    base: 'XRP',
    quote: 'USDT',
    name: 'Ripple',
    assetType: 'crypto',
    wsSymbol: 'xrpusdt',
    coinbaseProductId: 'XRP-USD',
    decimals: 4,
    isPopular: true,
  },
  {
    symbol: 'BNBUSDT',
    base: 'BNB',
    quote: 'USDT',
    name: 'BNB',
    assetType: 'crypto',
    wsSymbol: 'bnbusdt',
    decimals: 2,
    isPopular: true,
  },
  {
    symbol: 'DOGEUSDT',
    base: 'DOGE',
    quote: 'USDT',
    name: 'Dogecoin',
    assetType: 'crypto',
    wsSymbol: 'dogeusdt',
    coinbaseProductId: 'DOGE-USD',
    decimals: 5,
    isPopular: true,
  },
  {
    symbol: 'ADAUSDT',
    base: 'ADA',
    quote: 'USDT',
    name: 'Cardano',
    assetType: 'crypto',
    wsSymbol: 'adausdt',
    coinbaseProductId: 'ADA-USD',
    decimals: 4,
    isPopular: true,
  },
  {
    symbol: 'AVAXUSDT',
    base: 'AVAX',
    quote: 'USDT',
    name: 'Avalanche',
    assetType: 'crypto',
    wsSymbol: 'avaxusdt',
    coinbaseProductId: 'AVAX-USD',
    decimals: 2,
    isPopular: true,
  },
  {
    symbol: 'LINKUSDT',
    base: 'LINK',
    quote: 'USDT',
    name: 'Chainlink',
    assetType: 'crypto',
    wsSymbol: 'linkusdt',
    coinbaseProductId: 'LINK-USD',
    decimals: 3,
    isPopular: false,
  },
  {
    symbol: 'SUIUSDT',
    base: 'SUI',
    quote: 'USDT',
    name: 'Sui',
    assetType: 'crypto',
    wsSymbol: 'suiusdt',
    coinbaseProductId: 'SUI-USD',
    decimals: 4,
    isPopular: false,
  },
];

export interface CurrencyMeta {
  code: string;
  name: string;
  assetType: AssetType;
  symbolChar: string;
}

export const FEATURED_CURRENCIES: CurrencyMeta[] = [
  { code: 'USD', name: 'US Dollar', assetType: 'fiat', symbolChar: '$' },
  { code: 'INR', name: 'Indian Rupee', assetType: 'fiat', symbolChar: '₹' },
  { code: 'EUR', name: 'Euro', assetType: 'fiat', symbolChar: '€' },
  { code: 'GBP', name: 'British Pound', assetType: 'fiat', symbolChar: '£' },
  { code: 'JPY', name: 'Japanese Yen', assetType: 'fiat', symbolChar: '¥' },
  { code: 'AED', name: 'UAE Dirham', assetType: 'fiat', symbolChar: 'د.إ' },
  { code: 'SGD', name: 'Singapore Dollar', assetType: 'fiat', symbolChar: 'S$' },
  { code: 'CAD', name: 'Canadian Dollar', assetType: 'fiat', symbolChar: 'C$' },
  { code: 'AUD', name: 'Australian Dollar', assetType: 'fiat', symbolChar: 'A$' },
  { code: 'CHF', name: 'Swiss Franc', assetType: 'fiat', symbolChar: 'CHF' },
  { code: 'XAU', name: 'Gold (Troy Oz)', assetType: 'metal', symbolChar: 'Au' },
  { code: 'XAG', name: 'Silver (Troy Oz)', assetType: 'metal', symbolChar: 'Ag' },
  { code: 'XPT', name: 'Platinum (Troy Oz)', assetType: 'metal', symbolChar: 'Pt' },
];
