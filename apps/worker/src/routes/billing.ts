import { Hono } from 'hono';
import {
  CreateOrderRequestSchema,
  PRO_PLANS,
  VerifyPaymentRequestSchema,
} from '@nextrate/shared';
import type { Env, HonoVariables } from '../types.js';
import { elevateProfileToPro, requireAuth } from '../middleware/auth.js';
import {
  createRazorpayOrder,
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
  await fetch(`${env.SUPABASE_URL}/rest/v1/subscriptions`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify(row),
  });
}

billingRoutes.post('/create-order', requireAuth, async (c) => {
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
      amountPaise: order.amount,
      currency: order.currency,
      keyId: c.env.RAZORPAY_KEY_ID!,
      planId: parsed.data.planId,
    });
  } catch {
    return c.json(
      {
        error: 'Unable to initialize Razorpay checkout order.',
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
    return c.json(
      { error: 'Invalid payment verification payload' },
      400,
    );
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

  const plan = PRO_PLANS[planId];
  const expiresAt = new Date(
    Date.now() + plan.durationDays * 86400 * 1000,
  ).toISOString();

  await elevateProfileToPro(c.env, user.id, expiresAt);
  await recordSubscriptionRow(c.env, {
    user_id: user.id,
    razorpay_order_id,
    razorpay_payment_id,
    status: 'captured',
    amount_paise: plan.amountPaise,
    currency: plan.currency,
  });

  return c.json({
    verified: true,
    plan: 'pro',
    pro_expires_at: expiresAt,
  });
});

interface RazorpayWebhookPayload {
  event?: string;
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

  const signatureHeader = c.req.header('X-Razorpay-Signature') ?? '';
  const rawBody = await c.req.text();

  const valid = await verifyRazorpayWebhookSignature({
    rawBody,
    signatureHeader,
    webhookSecret,
  });

  if (!valid) {
    return c.json({ error: 'Invalid webhook signature' }, 400);
  }

  const event = JSON.parse(rawBody) as RazorpayWebhookPayload;
  const eventType = event.event ?? '';

  if (eventType === 'payment.captured' || eventType === 'order.paid') {
    const payment = event.payload?.payment?.entity;
    const userId = payment?.notes?.user_id;
    const planIdRaw = payment?.notes?.plan_id;
    const planKey =
      planIdRaw === 'pro_annual' ? 'pro_annual' : 'pro_monthly';
    const plan = PRO_PLANS[planKey];

    if (userId && payment?.order_id && payment?.id) {
      const expiresAt = new Date(
        Date.now() + plan.durationDays * 86400 * 1000,
      ).toISOString();

      await elevateProfileToPro(c.env, userId, expiresAt);
      await recordSubscriptionRow(c.env, {
        user_id: userId,
        razorpay_order_id: payment.order_id,
        razorpay_payment_id: payment.id,
        status: 'captured',
        amount_paise: payment.amount ?? plan.amountPaise,
        currency: payment.currency ?? plan.currency,
      });
    }
  }

  return c.json({ received: true }, 200);
});
