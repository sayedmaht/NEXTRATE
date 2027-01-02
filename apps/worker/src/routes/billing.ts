import { Hono } from 'hono';
import {
  CreateOrderRequestSchema,
  PRO_PLANS,
  VerifyPaymentRequestSchema,
} from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import { elevateProfileToPro, requireAuth } from '../middleware/auth.js';
import { getRuntimeFlags } from '../services/featureFlags.js';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../services/razorpay.js';

export const billingRoutes = new Hono<{
  Bindings: Env;
  Variables: HonoVariables;
}>();

function isRazorpayConfigured(env: Env): boolean {
  return Boolean(env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim());
}

interface SubscriptionLookupRow {
  user_id: string;
  status: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
}

async function fetchSubscriptionByOrderId(
  env: Env,
  orderId: string,
): Promise<SubscriptionLookupRow | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/subscriptions?razorpay_order_id=eq.${encodeURIComponent(orderId)}&select=user_id,status,razorpay_order_id,razorpay_payment_id`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as SubscriptionLookupRow[];
  return rows[0] ?? null;
}

async function fetchSubscriptionByPaymentId(
  env: Env,
  paymentId: string,
): Promise<SubscriptionLookupRow | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/subscriptions?razorpay_payment_id=eq.${encodeURIComponent(paymentId)}&select=user_id,status,razorpay_order_id,razorpay_payment_id`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as SubscriptionLookupRow[];
  return rows[0] ?? null;
}

async function recordSubscriptionRow(
  env: Env,
  row: {
    user_id: string;
    razorpay_order_id: string;
    razorpay_payment_id: string | null;
    status: string;
    amount_paise: number;
    currency: string;
  },
): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  await fetch(
    `${env.SUPABASE_URL}/rest/v1/subscriptions?on_conflict=razorpay_order_id`,
    {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(row),
    },
  );
}

billingRoutes.post('/create-order', requireAuth, async (c) => {
  if (c.get('isAdmin') || c.get('profile')?.is_admin) {
    return c.json(
      {
        alreadyUnlocked: true,
        reason: 'admin',
      },
      200,
    );
  }

  const flags = await getRuntimeFlags(c.env);
  if (!flags.razorpay_billing) {
    return c.json(
      {
        error: 'Billing is temporarily paused by administrator.',
        code: 'BILLING_DISABLED',
      },
      503,
    );
  }

  if (!isRazorpayConfigured(c.env)) {
    return c.json(
      {
        error: 'Payments not configured in this environment',
        code: 'BILLING_NOT_CONFIGURED',
      },
      503,
    );
  }

  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateOrderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid plan selection' }, 400);
  }

  const plan = PRO_PLANS[parsed.data.planId];
  const receipt = `nr_${user.id.slice(0, 8)}_${Date.now()}`;

  try {
    const order = await createRazorpayOrder({
      keyId: c.env.RAZORPAY_KEY_ID!,
      keySecret: c.env.RAZORPAY_KEY_SECRET!,
      amountPaise: plan.amountPaise,
      currency: plan.currency,
      receipt,
      notes: {
        user_id: user.id,
        plan_id: parsed.data.planId,
      },
    });

    await recordSubscriptionRow(c.env, {
      user_id: user.id,
      razorpay_order_id: order.id,
      razorpay_payment_id: null,
      status: 'created',
      amount_paise: order.amount,
      currency: order.currency,
    });

    return c.json({
      orderId: order.id,
      amount: order.amount,
      amountPaise: order.amount,
      currency: order.currency,
      keyId: c.env.RAZORPAY_KEY_ID!,
      planId: parsed.data.planId,
    });
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : 'Unable to initialize Razorpay order.';
    return c.json(
      {
        error: detail,
        code: 'RAZORPAY_ORDER_ERROR',
      },
      502,
    );
  }
});

billingRoutes.post('/verify', requireAuth, async (c) => {
  if (!isRazorpayConfigured(c.env)) {
    return c.json(
      {
        error: 'Payments not configured in this environment',
        code: 'BILLING_NOT_CONFIGURED',
      },
      503,
    );
  }

  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = VerifyPaymentRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payment verification payload' }, 400);
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, planId } =
    parsed.data;

  const valid = await verifyRazorpayPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    keySecret: c.env.RAZORPAY_KEY_SECRET!,
  });

  if (!valid) {
    return c.json(
      { error: 'Payment signature verification failed', code: 'INVALID_SIGNATURE' },
      400,
    );
  }

  const [existingOrder, existingPayment] = await Promise.all([
    fetchSubscriptionByOrderId(c.env, razorpay_order_id),
    fetchSubscriptionByPaymentId(c.env, razorpay_payment_id),
  ]);

  // Zero IDOR: reject if order or payment belongs to another user
  if (
    (existingOrder && existingOrder.user_id !== user.id) ||
    (existingPayment && existingPayment.user_id !== user.id)
  ) {
    return c.json(
      { error: 'Order ownership mismatch', code: 'FORBIDDEN' },
      403,
    );
  }

  const plan = PRO_PLANS[planId];
  const existingExpiry = c.get('profile')?.pro_expires_at;

  // Anti-replay: never re-extend pro_expires_at if this order or payment was already captured
  if (
    existingOrder?.status === 'captured' ||
    existingPayment?.status === 'captured'
  ) {
    return c.json({
      verified: true,
      plan: 'pro',
      pro_expires_at:
        existingExpiry ??
        new Date(Date.now() + plan.durationDays * 86400 * 1000).toISOString(),
    });
  }

  // Server-to-server verification directly against Razorpay Payments API
  const rzpPayment = await fetchRazorpayPayment({
    keyId: c.env.RAZORPAY_KEY_ID!,
    keySecret: c.env.RAZORPAY_KEY_SECRET!,
    paymentId: razorpay_payment_id,
  });

  if (
    !rzpPayment ||
    rzpPayment.order_id !== razorpay_order_id ||
    (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized') ||
    rzpPayment.amount !== plan.amountPaise ||
    rzpPayment.currency !== plan.currency
  ) {
    return c.json(
      {
        error: 'Payment status or amount verification failed with Razorpay',
        code: 'PAYMENT_VERIFICATION_FAILED',
      },
      400,
    );
  }

  const baseMs =
    existingExpiry && new Date(existingExpiry).getTime() > Date.now()
      ? new Date(existingExpiry).getTime()
      : Date.now();
  const expiresAt = new Date(
    baseMs + plan.durationDays * 86400 * 1000,
  ).toISOString();

  await elevateProfileToPro(c.env, user.id, expiresAt);
  await recordSubscriptionRow(c.env, {
    user_id: user.id,
    razorpay_order_id,
    razorpay_payment_id,
    status: 'captured',
    amount_paise: rzpPayment.amount,
    currency: rzpPayment.currency,
  });

  return c.json({
    verified: true,
    plan: 'pro',
    pro_expires_at: expiresAt,
  });
});

interface RazorpayWebhookPayload {
  event?: string;
  created_at?: number;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        notes?: Record<string, string>;
      };
    };
  };
}

billingRoutes.post('/webhook', async (c) => {
  const webhookSecret = c.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return c.json(
      {
        error: 'Payments not configured in this environment',
        code: 'BILLING_NOT_CONFIGURED',
      },
      503,
    );
  }

  const signatureHeader = c.req.header('X-Razorpay-Signature')?.trim() ?? '';
  if (!signatureHeader) {
    return c.json({ error: 'Missing X-Razorpay-Signature header' }, 400);
  }

  const rawBody = await c.req.text();
  if (!rawBody) {
    return c.json({ error: 'Empty webhook payload' }, 400);
  }

  const valid = await verifyRazorpayWebhookSignature({
    rawBody,
    signatureHeader,
    webhookSecret,
  });

  if (!valid) {
    return c.json({ error: 'Invalid webhook signature' }, 400);
  }

  let event: RazorpayWebhookPayload;
  try {
    event = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return c.json({ error: 'Malformed webhook JSON' }, 400);
  }

  // Reject stale webhook replays older than 15 minutes
  if (
    typeof event.created_at === 'number' &&
    Math.floor(Date.now() / 1000) - event.created_at > 900
  ) {
    return c.json({ error: 'Stale webhook payload rejected' }, 400);
  }

  const eventType = event.event ?? '';
  if (eventType === 'payment.captured' || eventType === 'order.paid') {
    const payment = event.payload?.payment?.entity;
    const userId = payment?.notes?.user_id;
    const planIdRaw = payment?.notes?.plan_id;
    const planKey = planIdRaw === 'pro_annual' ? 'pro_annual' : 'pro_monthly';
    const plan = PRO_PLANS[planKey];

    if (userId && payment?.order_id && payment?.id) {
      if (
        (typeof payment.amount === 'number' &&
          payment.amount !== plan.amountPaise) ||
        (payment.currency && payment.currency !== plan.currency)
      ) {
        return c.json(
          { error: 'Webhook amount/currency mismatch rejected' },
          400,
        );
      }

      // Idempotency & anti-replay guard on BOTH order_id and payment_id
      const [existingOrder, existingPayment] = await Promise.all([
        fetchSubscriptionByOrderId(c.env, payment.order_id),
        fetchSubscriptionByPaymentId(c.env, payment.id),
      ]);
      if (
        existingOrder?.status === 'captured' ||
        existingPayment?.status === 'captured'
      ) {
        return c.json({ received: true, duplicate: true }, 200);
      }

      const expiresAt = new Date(
        Date.now() + plan.durationDays * 86400 * 1000,
      ).toISOString();

      await elevateProfileToPro(c.env, userId, expiresAt);
      await recordSubscriptionRow(c.env, {
        user_id: userId,
        razorpay_order_id: payment.order_id,
        razorpay_payment_id: payment.id,
        status: 'captured',
        amount_paise: plan.amountPaise,
        currency: plan.currency,
      });
    }
  }

  return c.json({ received: true }, 200);
});
