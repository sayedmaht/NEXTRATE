import type { UserProfile } from '@nextrate/shared';

export interface Env {
  // Static assets binding (apps/web/dist)
  ASSETS?: Fetcher;

  // Public vars from wrangler.toml
  ENVIRONMENT?: string;
  GROQ_DEEP_MODEL: string;
  GROQ_FAST_MODEL: string;
  GROQ_FALLBACK_MODEL: string;
  ALLOWED_ORIGINS: string;

  // Secrets (from .dev.vars locally or `wrangler secret put` in production)
  GROQ_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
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
}
