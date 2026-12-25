import type { ClientErrorReport } from '@nextrate/shared';
import type { Env } from '../types.js';

function sanitizeString(input: string, maxLen: number): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(gsk_|sb_secret_|rzp_live_|rzp_test_)[A-Za-z0-9_-]+/g, '[REDACTED]')
    .slice(0, maxLen);
}

async function sendToSentryIfConfigured(
  dsn: string | undefined,
  report: ClientErrorReport,
  environment: string,
): Promise<void> {
  if (!dsn?.trim()) return;
  try {
    const parsed = new URL(dsn.trim());
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, '');
    if (!publicKey || !projectId) return;

    const endpoint = `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`;
    await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=nextrate-worker/2.0`,
      },
      body: JSON.stringify({
        event_id: crypto.randomUUID().replace(/-/g, ''),
        timestamp: Math.floor(Date.now() / 1000),
        platform: 'javascript',
        level: 'error',
        environment,
        release: report.appVersion,
        message: sanitizeString(report.message, 500),
        tags: {
          source: report.source,
          route: report.route,
        },
        extra: {
          stack: report.stack ? sanitizeString(report.stack, 2000) : undefined,
          ...report.metadata,
        },
      }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Never fail primary request due to telemetry transport
  }
}

export async function persistErrorLog(
  env: Env,
  rawReport: ClientErrorReport,
): Promise<void> {
  const report: ClientErrorReport = {
    source: rawReport.source,
    route: sanitizeString(rawReport.route, 200),
    appVersion: sanitizeString(rawReport.appVersion, 40),
    message: sanitizeString(rawReport.message, 1000),
    stack: rawReport.stack ? sanitizeString(rawReport.stack, 4000) : undefined,
    metadata: rawReport.metadata,
  };

  const tasks: Array<Promise<unknown>> = [
    sendToSentryIfConfigured(
      env.SENTRY_DSN,
      report,
      env.ENVIRONMENT || 'production',
    ),
  ];

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    tasks.push(
      fetch(`${env.SUPABASE_URL}/rest/v1/error_logs`, {
        method: 'POST',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: report.source,
          route: report.route,
          app_version: report.appVersion,
          message: report.message,
          stack: report.stack ?? null,
          metadata: report.metadata ?? {},
        }),
        signal: AbortSignal.timeout(2500),
      }).catch(() => null),
    );
  }

  await Promise.allSettled(tasks);
}
