const encoder = new TextEncoder();

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
    return null;
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return bytes;
}

async function verifyHmacSha256Hex(
  secret: string,
  payload: string,
  signatureHex: string,
): Promise<boolean> {
  const sigBytes = hexToBytes(signatureHex);
  if (!sigBytes) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );

  return crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    encoder.encode(payload),
  );
}

export async function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): Promise<boolean> {
  return verifyHmacSha256Hex(
    params.keySecret,
    `${params.orderId}|${params.paymentId}`,
    params.signature,
  );
}

export async function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
}): Promise<boolean> {
  return verifyHmacSha256Hex(
    params.webhookSecret,
    params.rawBody,
    params.signatureHeader,
  );
}

export interface RazorpayOrderCreateResult {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export async function createRazorpayOrder(params: {
  keyId: string;
  keySecret: string;
  amountPaise: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}): Promise<RazorpayOrderCreateResult> {
  const basicAuth = btoa(`${params.keyId}:${params.keySecret}`);
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: params.currency,
      receipt: params.receipt,
      notes: params.notes,
    }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: { description?: string; reason?: string; code?: string };
    } | null;
    const desc =
      errBody?.error?.description ||
      errBody?.error?.reason ||
      `HTTP ${res.status}`;
    throw new Error(`RAZORPAY_ORDER_FAILED (${res.status}): ${desc}`);
  }

  return (await res.json()) as RazorpayOrderCreateResult;
}

export interface RazorpayPaymentEntity {
  id: string;
  order_id: string | null;
  status: string;
  amount: number;
  currency: string;
  captured?: boolean;
}

export async function fetchRazorpayPayment(params: {
  keyId: string;
  keySecret: string;
  paymentId: string;
}): Promise<RazorpayPaymentEntity | null> {
  const basicAuth = btoa(`${params.keyId}:${params.keySecret}`);
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    },
  ).catch(() => null);

  if (!res || !res.ok) return null;
  return (await res.json()) as RazorpayPaymentEntity;
}
