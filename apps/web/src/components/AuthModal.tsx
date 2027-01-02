import { useEffect, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { KeyRound, Loader2, Lock, Mail, Sparkles, X } from 'lucide-react';
import { notify } from '../lib/notify';
import {
  getOrInitSupabaseClient,
  getSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  supabaseReady: boolean;
  reason?: string;
  onClose: () => void;
  onSuccess: () => void;
}

const AuthFormSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters'),
});

const TotpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit authenticator code'),
});

export function AuthModal({
  open,
  supabaseReady,
  reason,
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    totp?: string;
  }>({});
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [resolvedReady, setResolvedReady] = useState(
    supabaseReady || isSupabaseConfigured(),
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // 2FA TOTP step state
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    if (getSupabaseClient()) {
      setResolvedReady(true);
      return;
    }
    setConfigLoading(true);
    void getOrInitSupabaseClient()
      .then((sb) => {
        if (!active) return;
        setResolvedReady(Boolean(sb));
      })
      .finally(() => {
        if (active) setConfigLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, supabaseReady]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const parsed = AuthFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrs: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email') nextErrs.email = issue.message;
        if (issue.path[0] === 'password') nextErrs.password = issue.message;
      }
      setFieldErrors(nextErrs);
      return;
    }
    setFieldErrors({});

    const sb = await getOrInitSupabaseClient();
    if (!sb) {
      setError(
        'Supabase URL / Anon key not available. Check SUPABASE_URL and SUPABASE_ANON_KEY in Cloudflare Worker Variables (or VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).',
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error: signInErr } = await sb.auth.signInWithPassword({
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (signInErr) throw signInErr;

        // Check whether user has 2FA (AAL2) enrolled
        const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
          const { data: factors } = await sb.auth.mfa.listFactors();
          const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
          if (verifiedTotp) {
            setMfaFactorId(verifiedTotp.id);
            setTotpCode('');
            setLoading(false);
            return;
          }
        }

        notify.success(`Signed in as ${parsed.data.email}`);
        onSuccess();
        onClose();
      } else {
        const { error: signUpErr } = await sb.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (signUpErr) throw signUpErr;
        setNotice(
          'Account created! Check your email to confirm, or sign in directly if email confirmation is disabled.',
        );
        notify.success('Account created successfully');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleTotpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = TotpSchema.safeParse({ code: totpCode });
    if (!parsed.success) {
      setFieldErrors({ totp: parsed.error.issues[0]?.message });
      return;
    }
    setFieldErrors({});
    const sb = getSupabaseClient();
    if (!sb || !mfaFactorId) return;

    setLoading(true);
    setError(null);
    try {
      const { error: verifyErr } = await sb.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: parsed.data.code,
      });
      if (verifyErr) throw verifyErr;

      notify.success('2FA verified — signed in');
      setMfaFactorId(null);
      setTotpCode('');
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid 2FA code');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const supabase = await getOrInitSupabaseClient();
      if (!supabase) {
        setError(
          'Supabase authentication is not configured. Verify SUPABASE_URL and SUPABASE_ANON_KEY in Worker settings.',
        );
        return;
      }

      const { data, error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
          scopes: 'openid email profile',
        },
      });

      if (oauthErr) {
        setError(oauthErr.message);
        return;
      }

      if (data?.url) {
        window.location.assign(data.url);
      } else {
        setError(
          'Google OAuth did not return a redirect URL. Confirm Google provider is enabled in Supabase Authentication → Providers.',
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to launch Google authentication.',
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="neu-card-lg relative w-full max-w-md bg-[#FFFDF7] p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="neu-btn absolute right-4 top-4 bg-[#FFE4E6] p-1.5 text-[#1A1A1A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#FACC15] px-2.5 py-1 text-[11px] font-bold uppercase text-[#1A1A1A]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>NextRate Cloud Sync</span>
        </div>

        {mfaFactorId ? (
          <>
            <h2 className="font-display mt-3 text-2xl font-bold text-[#1A1A1A]">
              2FA Verification Required
            </h2>
            <p className="mt-1 text-xs font-medium text-[#52525B]">
              Enter the 6-digit code from your authenticator app to finish
              signing in.
            </p>
            <form onSubmit={handleTotpSubmit} className="mt-5 space-y-3">
              <div>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => {
                      setTotpCode(e.target.value);
                      setFieldErrors({});
                    }}
                    placeholder="123456"
                    className={`neu-input w-full py-2 pl-9 pr-3 text-center text-base font-bold tracking-widest tabular-nums ${
                      fieldErrors.totp ? 'border-[#DC2626]' : ''
                    }`}
                  />
                </div>
                {fieldErrors.totp && (
                  <p className="mt-1 text-[11px] font-bold text-[#DC2626]">
                    {fieldErrors.totp}
                  </p>
                )}
              </div>

              {error && (
                <p className="border-2 border-[#1A1A1A] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#BE123C]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="neu-btn flex w-full items-center justify-center gap-2 bg-[#0369A1] py-2.5 text-sm font-bold uppercase text-white disabled:opacity-50"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Verify 2FA Code</span>
              </button>
            </form>
          </>
        ) : (
          <>
            <h2 className="font-display mt-3 text-2xl font-bold text-[#1A1A1A]">
              {mode === 'signin'
                ? 'Sign In to NextRate AI'
                : 'Create Free Account'}
            </h2>
            <p className="mt-1 text-xs font-medium text-[#52525B]">
              {reason ??
                'Sync your Watchlist, Price Alerts, Saved AI Reports, and Pro plan across web & Android.'}
            </p>

            {!resolvedReady && !configLoading && (
              <div className="mt-4 border-2 border-[#1A1A1A] bg-[#FEF08A] p-3 text-xs font-bold text-[#1A1A1A]">
                Guest mode is active. Ensure <code>SUPABASE_URL</code> and{' '}
                <code>SUPABASE_ANON_KEY</code> are set in Cloudflare Worker
                Variables to enable sign-in.
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-[#1A1A1A]">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }}
                    placeholder="trader@example.com"
                    className={`neu-input w-full py-2 pl-9 pr-3 text-sm font-medium ${
                      fieldErrors.email ? 'border-[#DC2626]' : ''
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p className="mt-1 text-[11px] font-bold text-[#DC2626]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-[#1A1A1A]">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        password: undefined,
                      }));
                    }}
                    placeholder="••••••••"
                    className={`neu-input w-full py-2 pl-9 pr-3 text-sm font-medium ${
                      fieldErrors.password ? 'border-[#DC2626]' : ''
                    }`}
                  />
                </div>
                {fieldErrors.password && (
                  <p className="mt-1 text-[11px] font-bold text-[#DC2626]">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {error && (
                <p className="border-2 border-[#1A1A1A] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#BE123C]">
                  {error}
                </p>
              )}
              {notice && (
                <p className="border-2 border-[#1A1A1A] bg-[#DCFCE7] px-3 py-2 text-xs font-bold text-[#15803D]">
                  {notice}
                </p>
              )}

              <button
                type="submit"
                disabled={loading || googleLoading || configLoading}
                className="neu-btn flex w-full items-center justify-center gap-2 bg-[#0369A1] py-2.5 text-sm font-bold uppercase text-white disabled:opacity-50"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {loading
                    ? 'Authenticating…'
                    : mode === 'signin'
                      ? 'Sign In'
                      : 'Create Account'}
                </span>
              </button>
            </form>

            <button
              type="button"
              disabled={loading || googleLoading || configLoading}
              onClick={() => void handleGoogleLogin()}
              className="neu-btn mt-3 flex w-full items-center justify-center gap-2 bg-[#FFFFFF] py-2.5 text-xs font-bold uppercase text-[#1A1A1A] disabled:opacity-50"
            >
              {(googleLoading || configLoading) && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              <span>
                {googleLoading
                  ? 'Redirecting to Google…'
                  : configLoading
                    ? 'Preparing Auth…'
                    : 'Continue with Google'}
              </span>
            </button>

            <div className="mt-4 text-center text-xs font-medium text-[#52525B]">
              {mode === 'signin' ? (
                <>
                  New to NextRate AI?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setFieldErrors({});
                    }}
                    className="font-bold text-[#0369A1] underline"
                  >
                    Create account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setFieldErrors({});
                    }}
                    className="font-bold text-[#0369A1] underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
