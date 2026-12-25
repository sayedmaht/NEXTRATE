import type { UserProfile } from '@nextrate/shared';

export interface Env {
  ASSETS?: Fetcher;

  // Public vars from wrangler.toml
  ENVIRONMENT?: string;
  GROQ_DEEP_MODEL: string;
  GROQ_FAST_MODEL: string;
  GROQ_FALLBACK_MODEL: string;
  ALLOWED_ORIGINS: string;

  // Core Secrets
  GROQ_API_KEY?: string;
  ADMIN_EMAILS?: string;
  ADMIN_EMAIL?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;

  // Optional Payment, Multi-Provider AI Failover, Alerts & Observability Secrets
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  CF_AI_GATEWAY_URL?: string;
  TELEGRAM_BOT_TOKEN?: string;
  SENTRY_DSN?: string;
}

export interface AuthUser {
  id: string;
  email: string | null;
}

export interface HonoVariables {
  user: AuthUser | null;
  profile: UserProfile | null;
  accessToken: string | null;
  isAdmin: boolean;
}
