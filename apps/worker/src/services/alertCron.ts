import { isSafePublicHttpsUrl } from '@nextrate/shared';
import type { Env } from '../types.js';

interface AlertRow {
  id: string;
  user_id: string;
  symbol: string;
  target_price: number;
  direction: 'above' | 'below';
  delivery_channel?: 'in_app' | 'telegram' | 'webhook';
  webhook_url?: string | null;
  telegram_chat_id?: string | null;
  cooldown_minutes?: number;
  triggered_at?: string | null;
}

export async function runCloudAlertCron(env: Env): Promise<{
  checked: number;
  triggered: number;
}> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { checked: 0, triggered: 0 };
  }

  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };

  const alertsRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/price_alerts?is_active=eq.true&select=id,user_id,symbol,target_price,direction,delivery_channel,webhook_url,telegram_chat_id,cooldown_minutes,triggered_at&limit=100`,
    { headers, signal: AbortSignal.timeout(4000) },
  ).catch(() => null);

  if (!alertsRes || !alertsRes.ok) {
    return { checked: 0, triggered: 0 };
  }

  const alerts = (await alertsRes.json()) as AlertRow[];
  if (!Array.isArray(alerts) || alerts.length === 0) {
    return { checked: 0, triggered: 0 };
  }

  // Fetch live prices from Binance Vision + fawazahmed0 FX once per cron tick
  const priceMap = new Map<string, number>();

  const [binanceRes, fiatRes] = await Promise.allSettled([
    fetch('https://data-api.binance.vision/api/v3/ticker/price', {
      signal: AbortSignal.timeout(4000),
    }),
    fetch(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
      { signal: AbortSignal.timeout(4000) },
    ),
  ]);

  if (binanceRes.status === 'fulfilled' && binanceRes.value.ok) {
    const rows = (await binanceRes.value.json()) as Array<{
      symbol: string;
      price: string;
    }>;
    for (const r of rows) {
      const p = Number(r.price);
      if (Number.isFinite(p) && p > 0) priceMap.set(r.symbol, p);
    }
  }

  if (fiatRes.status === 'fulfilled' && fiatRes.value.ok) {
    const fx = (await fiatRes.value.json()) as {
      usd?: Record<string, number>;
    };
    if (fx.usd) {
      for (const [k, v] of Object.entries(fx.usd)) {
        if (typeof v === 'number' && v > 0) {
          priceMap.set(k.toUpperCase(), 1 / v);
        }
      }
    }
  }

  let triggeredCount = 0;
  const now = Date.now();

  for (const alert of alerts) {
    const sym = alert.symbol.toUpperCase();
    const livePrice = priceMap.get(sym) ?? priceMap.get(`${sym}USDT`);
    if (!livePrice) continue;

    const target = Number(alert.target_price);
    const hit =
      (alert.direction === 'above' && livePrice >= target) ||
      (alert.direction === 'below' && livePrice <= target);
    if (!hit) continue;

    const cooldownMs = (alert.cooldown_minutes ?? 15) * 60 * 1000;
    if (alert.triggered_at) {
      const lastMs = new Date(alert.triggered_at).getTime();
      if (Number.isFinite(lastMs) && now - lastMs < cooldownMs) {
        continue;
      }
    }

    triggeredCount += 1;
    const text = `⚡ NextRate Alert: ${sym} crossed ${alert.direction} $${target.toLocaleString()} (Live: $${livePrice.toLocaleString()})`;

    // Dispatch Telegram if configured
    if (
      alert.delivery_channel === 'telegram' &&
      alert.telegram_chat_id &&
      env.TELEGRAM_BOT_TOKEN?.trim()
    ) {
      await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN.trim()}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: alert.telegram_chat_id,
            text,
          }),
          signal: AbortSignal.timeout(3000),
        },
      ).catch(() => null);
    }

    // Dispatch Webhook if configured (strict SSRF guard)
    if (
      alert.delivery_channel === 'webhook' &&
      alert.webhook_url &&
      isSafePublicHttpsUrl(alert.webhook_url)
    ) {
      await fetch(alert.webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: text,
          text,
          symbol: sym,
          direction: alert.direction,
          targetPrice: target,
          livePrice,
          triggeredAt: new Date(now).toISOString(),
        }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
    }

    // Record triggered_at timestamp in Supabase
    await fetch(
      `${env.SUPABASE_URL}/rest/v1/price_alerts?id=eq.${encodeURIComponent(alert.id)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ triggered_at: new Date(now).toISOString() }),
        signal: AbortSignal.timeout(3000),
      },
    ).catch(() => null);
  }

  return { checked: alerts.length, triggered: triggeredCount };
}
