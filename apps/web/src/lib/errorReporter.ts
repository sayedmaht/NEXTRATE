const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN?.trim() ?? '';

function sanitizeText(raw: string, maxLen: number): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(gsk_|sb_secret_|rzp_live_|rzp_test_)[A-Za-z0-9_-]+/g, '[REDACTED]')
    .slice(0, maxLen);
}

async function sendToSentryDsn(
  message: string,
  stack?: string,
  route = '/',
): Promise<void> {
  if (!SENTRY_DSN) return;
  try {
    const parsed = new URL(SENTRY_DSN);
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, '');
    if (!publicKey || !projectId) return;

    await fetch(`${parsed.protocol}//${parsed.host}/api/${projectId}/store/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=nextrate-web/2.0`,
      },
      body: JSON.stringify({
        event_id: crypto.randomUUID().replace(/-/g, ''),
        timestamp: Math.floor(Date.now() / 1000),
        platform: 'javascript',
        level: 'error',
        release: '2.0.0',
        message: sanitizeText(message, 500),
        tags: { route },
        extra: { stack: stack ? sanitizeText(stack, 2000) : undefined },
      }),
    });
  } catch {
    // Ignore telemetry network errors
  }
}

export function reportClientError(params: {
  message: string;
  stack?: string;
  route?: string;
  metadata?: Record<string, string | number | boolean>;
}): void {
  const route = params.route ?? window.location.pathname;
  const message = sanitizeText(params.message || 'Unknown UI error', 1000);
  const stack = params.stack ? sanitizeText(params.stack, 4000) : undefined;

  void sendToSentryDsn(message, stack, route);

  void fetch(`${API_BASE}/api/telemetry/error`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: 'web',
      route,
      appVersion: '2.0.0',
      message,
      stack,
      metadata: params.metadata,
    }),
  }).catch(() => {
    // Never throw inside error reporter
  });
}

let hooksInstalled = false;

export function installGlobalErrorHooks(): void {
  if (hooksInstalled) return;
  hooksInstalled = true;

  window.addEventListener('error', (event) => {
    reportClientError({
      message: event.message || 'Uncaught window error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    reportClientError({
      message:
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : 'Unhandled promise rejection',
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });
}
