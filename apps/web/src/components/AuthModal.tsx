import { useState, type FormEvent } from 'react';
import { Lock, Mail, Sparkles, X } from 'lucide-react';
import { getSupabaseClient, initSupabase } from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  supabaseReady: boolean;
  reason?: string;
  onClose: () => void;
  onSuccess: () => void;
}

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const sb = getSupabaseClient() ?? (await initSupabase());
    if (!sb) {
      setError(
        'Supabase URL / Anon key not available. Check SUPABASE_URL and SUPABASE_ANON_KEY in Cloudflare Worker Variables.',
      );
      return;
    }

    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'signin') {
        const { error: signInErr } = await sb.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) throw signInErr;
        onSuccess();
        onClose();
      } else {
        const { error: signUpErr } = await sb.auth.signUp({
          email,
          password,
        });
        if (signUpErr) throw signUpErr;
        setNotice(
          'Account created! Check your email to confirm, or sign in directly if email confirmation is disabled.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    const sb = getSupabaseClient() ?? (await initSupabase());
    if (!sb) return;
    setError(null);
    const { error: oauthErr } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (oauthErr) setError(oauthErr.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="neu-card-lg relative w-full max-w-md bg-[#FFFDF7] p-6">
        <button
          type="button"
          onClick={onClose}
          className="neu-btn absolute right-4 top-4 bg-[#FFE4E6] p-1.5 text-[#1A1A1A]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#FACC15] px-2.5 py-1 text-[11px] font-bold uppercase text-[#1A1A1A]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>NextRate Cloud Sync</span>
        </div>

        <h2 className="font-display mt-3 text-2xl font-bold text-[#1A1A1A]">
          {mode === 'signin' ? 'Sign In to NextRate AI' : 'Create Free Account'}
        </h2>
        <p className="mt-1 text-xs font-medium text-[#52525B]">
          {reason ??
            'Sync your Watchlist, Price Alerts, Saved AI Reports, and Pro plan across web & Android.'}
        </p>

        {!supabaseReady && (
          <div className="mt-4 border-2 border-[#1A1A1A] bg-[#FEF08A] p-3 text-xs font-bold text-[#1A1A1A]">
            Guest mode is active. Ensure <code>SUPABASE_URL</code> and{' '}
            <code>SUPABASE_ANON_KEY</code> (Publishable / anon public key) are
            set in Cloudflare Worker Variables to enable sign-in.
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[#1A1A1A]">
              Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="trader@example.com"
                className="neu-input w-full py-2 pl-9 pr-3 text-sm font-medium"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-[#1A1A1A]">
              Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="neu-input w-full py-2 pl-9 pr-3 text-sm font-medium"
              />
            </div>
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
            disabled={loading || !supabaseReady}
            className="neu-btn w-full bg-[#3B82F6] py-2.5 text-sm font-bold uppercase text-white disabled:opacity-50"
          >
            {loading
              ? 'Authenticating…'
              : mode === 'signin'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>

        <button
          type="button"
          disabled={!supabaseReady}
          onClick={handleGoogleLogin}
          className="neu-btn mt-3 w-full bg-[#FFFFFF] py-2.5 text-xs font-bold uppercase text-[#1A1A1A] disabled:opacity-50"
        >
          Continue with Google
        </button>

        <div className="mt-4 text-center text-xs font-medium text-[#52525B]">
          {mode === 'signin' ? (
            <>
              New to NextRate AI?{' '}
              <button
                type="button"
                onClick={() => setMode('signup')}
                className="font-bold text-[#3B82F6] underline"
              >
                Create account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => setMode('signin')}
                className="font-bold text-[#3B82F6] underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
