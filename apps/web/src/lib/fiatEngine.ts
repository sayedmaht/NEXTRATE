import {
  DEFAULT_CRYPTO_PAIRS,
  FEATURED_CURRENCIES,
  type FiatRates,
  type Ticker,
} from '@nextrate/shared';

const PRIMARY_FIAT_CDN =
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json';
const FALLBACK_FIAT_CDN =
  'https://latest.currency-api.pages.dev/v1/currencies/usd.json';

interface RawCurrencyApiResponse {
  date?: string;
  usd?: Record<string, number>;
}

export async function fetchFiatRates(): Promise<FiatRates> {
  const tryFetch = async (
    url: string,
    source: 'jsdelivr' | 'pages.dev',
  ): Promise<FiatRates> => {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`FIAT_CDN_${source}_${res.status}`);
    }
    const json = (await res.json()) as RawCurrencyApiResponse;
    if (!json.usd || typeof json.usd !== 'object') {
      throw new Error(`FIAT_CDN_${source}_INVALID`);
    }

    const rates: Record<string, number> = { usd: 1 };
    for (const [k, v] of Object.entries(json.usd)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        rates[k.toLowerCase()] = v;
      }
    }

    return {
      base: 'USD',
      date: json.date ?? new Date().toISOString().slice(0, 10),
      rates,
      source,
      fetchedAt: Date.now(),
    };
  };

  try {
    return await tryFetch(PRIMARY_FIAT_CDN, 'jsdelivr');
  } catch {
    return await tryFetch(FALLBACK_FIAT_CDN, 'pages.dev');
  }
}

export interface AssetOption {
  code: string;
  name: string;
  kind: 'crypto' | 'fiat' | 'metal';
  cryptoPairSymbol?: string;
}

export function getAllConvertibleAssets(): AssetOption[] {
  const cryptoOpts: AssetOption[] = DEFAULT_CRYPTO_PAIRS.map((p) => ({
    code: p.base,
    name: p.name,
    kind: 'crypto',
    cryptoPairSymbol: p.symbol,
  }));

  const fiatOpts: AssetOption[] = FEATURED_CURRENCIES.map((c) => ({
    code: c.code,
    name: c.name,
    kind: c.assetType,
  }));

  return [...cryptoOpts, ...fiatOpts];
}

export function getUsdPriceForAsset(
  code: string,
  tickers: Record<string, Ticker>,
  fiatRates: FiatRates | null,
): number | null {
  const upper = code.toUpperCase();
  if (upper === 'USD' || upper === 'USDT') return 1;

  const cryptoPair = DEFAULT_CRYPTO_PAIRS.find((p) => p.base === upper);
  if (cryptoPair) {
    const ticker = tickers[cryptoPair.symbol];
    if (ticker && ticker.price > 0) return ticker.price;
  }

  const ratePerUsd = fiatRates?.rates[upper.toLowerCase()];
  if (ratePerUsd && ratePerUsd > 0) {
    return 1 / ratePerUsd;
  }

  return null;
}

export function convertUniversalAmount(params: {
  amount: number;
  fromCode: string;
  toCode: string;
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
}): { output: number | null; unitRate: number | null } {
  if (!Number.isFinite(params.amount) || params.amount < 0) {
    return { output: null, unitRate: null };
  }

  const fromUsd = getUsdPriceForAsset(
    params.fromCode,
    params.tickers,
    params.fiatRates,
  );
  const toUsd = getUsdPriceForAsset(
    params.toCode,
    params.tickers,
    params.fiatRates,
  );

  if (!fromUsd || !toUsd || toUsd <= 0) {
    return { output: null, unitRate: null };
  }

  const unitRate = fromUsd / toUsd;
  return {
    output: params.amount * unitRate,
    unitRate,
  };
}
