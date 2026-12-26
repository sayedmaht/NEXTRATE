import {
  ChatResponseSchema,
  CreateOrderResponseSchema,
  DEFAULT_FEATURE_FLAGS,
  FeatureFlagsSchema,
  KlinesResponseSchema,
  OddsResponseSchema,
  SSEEventSchema,
  StrategyExplainResponseSchema,
  TickersResponseSchema,
  VerifyPaymentResponseSchema,
  type ChatRequest,
  type ChatResponse,
  type CreateOrderResponse,
  type CrowdOdd,
  type DeskRequest,
  type FeatureFlagKey,
  type FeatureFlags,
  type KlinesResponse,
  type SSEEvent,
  type StrategyExplainRequest,
  type StrategyExplainResponse,
  type TickersResponse,
  type Timeframe,
  type VerifyPaymentRequest,
  type VerifyPaymentResponse,
} from '@nextrate/shared';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function fetchMarketTickers(): Promise<TickersResponse> {
  const res = await fetch(apiUrl('/api/market/tickers'), {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to load market tickers (${res.status})`);
  }
  return TickersResponseSchema.parse(await res.json());
}

const inFlightKlines = new Map<string, Promise<KlinesResponse>>();

async function fetchDirectBinanceKlinesFallback(
  symbol: string,
  interval: Timeframe,
  limit: number,
): Promise<KlinesResponse> {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to load candles (${res.status})`);
  }
  const raw = (await res.json()) as Array<Array<string | number>>;
  const candles = raw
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
        c.time > 0 &&
        c.open > 0 &&
        c.high > 0 &&
        c.low > 0 &&
        c.close > 0,
    );
  return { symbol, interval, source: 'binance', candles };
}

export async function fetchKlines(
  symbol: string,
  interval: Timeframe,
  limit = 200,
): Promise<KlinesResponse> {
  const key = `${symbol.toUpperCase()}:${interval}:${limit}`;
  const existing = inFlightKlines.get(key);
  if (existing) return existing;

  const task = (async () => {
    const url = apiUrl(
      `/api/market/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
    );
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        return KlinesResponseSchema.parse(json);
      }
    } catch {
      // Fall back directly if crypto pair
    }
    if (symbol.toUpperCase().endsWith('USDT')) {
      return fetchDirectBinanceKlinesFallback(symbol.toUpperCase(), interval, limit);
    }
    throw new Error(`Failed to load candles for ${symbol}`);
  })().finally(() => {
    inFlightKlines.delete(key);
  });

  inFlightKlines.set(key, task);
  return task;
}

export async function fetchCrowdOdds(asset: string): Promise<CrowdOdd[]> {
  try {
    const url = apiUrl(`/api/market/odds?asset=${encodeURIComponent(asset)}`);
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const parsed = OddsResponseSchema.safeParse(await res.json());
    return parsed.success ? parsed.data.odds : [];
  } catch {
    return [];
  }
}

export async function streamAiDesk(params: {
  request: DeskRequest;
  accessToken: string | null;
  signal?: AbortSignal;
  onEvent: (event: SSEEvent) => void;
}): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.accessToken) {
    headers.Authorization = `Bearer ${params.accessToken}`;
  }

  const res = await fetch(apiUrl('/api/ai/desk'), {
    method: 'POST',
    headers,
    body: JSON.stringify(params.request),
    signal: params.signal,
  });

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => null)) as {
      error?: string;
      code?: string;
    } | null;
    throw new Error(
      errPayload?.error ?? `AI Market Desk error (${res.status})`,
    );
  }

  if (!res.body) {
    throw new Error('Streaming response body unavailable');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = '';
  let currentDataLines: string[] = [];

  const flushBlock = () => {
    if (!currentEvent || currentDataLines.length === 0) {
      currentEvent = '';
      currentDataLines = [];
      return;
    }
    const rawData = currentDataLines.join('\n');
    try {
      const parsedData = JSON.parse(rawData);
      const validated = SSEEventSchema.safeParse({
        event: currentEvent,
        data: parsedData,
      });
      if (validated.success) {
        params.onEvent(validated.data);
      }
    } catch {
      // Ignore malformed SSE frame
    }
    currentEvent = '';
    currentDataLines = [];
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (line === '') {
        flushBlock();
      } else if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        currentDataLines.push(line.slice(5).trim());
      }
    }
  }
  flushBlock();
}

export async function sendCopilotChat(
  request: ChatRequest,
  accessToken: string | null,
): Promise<ChatResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(apiUrl('/api/ai/chat'), {
    method: 'POST',
    headers,
    body: JSON.stringify(request),
  });

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(errPayload?.error ?? `Copilot error (${res.status})`);
  }

  const json = await res.json();
  return ChatResponseSchema.parse(json);
}

export async function createRazorpayOrder(
  planId: 'pro_monthly' | 'pro_annual',
  accessToken: string,
): Promise<CreateOrderResponse> {
  const res = await fetch(apiUrl('/api/billing/create-order'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ planId }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error ?? `Order creation failed (${res.status})`);
  }

  return CreateOrderResponseSchema.parse(await res.json());
}

export async function verifyRazorpayPayment(
  payload: VerifyPaymentRequest,
  accessToken: string,
): Promise<VerifyPaymentResponse> {
  const res = await fetch(apiUrl('/api/billing/verify'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error ?? `Payment verification failed (${res.status})`);
  }

  return VerifyPaymentResponseSchema.parse(await res.json());
}

export async function fetchRuntimeFlags(): Promise<FeatureFlags> {
  try {
    const res = await fetch(apiUrl('/api/config/flags'), {
      cache: 'no-store',
    });
    if (!res.ok) return DEFAULT_FEATURE_FLAGS;
    const json = (await res.json()) as { flags?: unknown };
    const parsed = FeatureFlagsSchema.safeParse(json.flags);
    return parsed.success ? parsed.data : DEFAULT_FEATURE_FLAGS;
  } catch {
    return DEFAULT_FEATURE_FLAGS;
  }
}

export async function updateAdminFlag(
  key: FeatureFlagKey,
  enabled: boolean,
  accessToken: string,
): Promise<FeatureFlags> {
  const res = await fetch(apiUrl('/api/admin/flags'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ key, enabled }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error ?? `Flag update failed (${res.status})`);
  }

  const json = (await res.json()) as { flags?: unknown };
  return FeatureFlagsSchema.parse(json.flags);
}

export interface AdminStatsResponse {
  aiCredits: {
    cacheHits: number;
    dedupedHits: number;
    upstreamCalls: number;
    deterministicFallbacks: number;
    totalRequests: number;
    savedPercent: number;
  };
  flags: FeatureFlags;
  providers: {
    groq: boolean;
    gemini: boolean;
    openrouter: boolean;
    cfAiGateway: boolean;
    telegramBot: boolean;
  };
  timestamp: number;
}

export async function fetchAdminStats(
  accessToken: string,
): Promise<AdminStatsResponse> {
  const res = await fetch(apiUrl('/api/admin/stats'), {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch admin stats (${res.status})`);
  }
  return (await res.json()) as AdminStatsResponse;
}

export async function fetchStrategyExplain(
  request: StrategyExplainRequest,
  accessToken: string | null,
): Promise<StrategyExplainResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const res = await fetch(apiUrl('/api/ai/strategy-explain'), {
    method: 'POST',
    headers,
    body: JSON.stringify(request),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error ?? `Strategy explainer error (${res.status})`);
  }
  return StrategyExplainResponseSchema.parse(await res.json());
}
