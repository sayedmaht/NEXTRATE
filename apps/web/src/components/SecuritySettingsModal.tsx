import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Palette,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

export type ThemeMode = 'neubrutalism' | 'obsidian' | 'oled';

interface SecuritySettingsModalProps {
  open: boolean;
  userId: string | null;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  onClose: () => void;
}

const TotpVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app'),
});

interface EnrolledTotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

export function SecuritySettingsModal({
  open,
  userId,
  theme,
  onThemeChange,
  onClose,
}: SecuritySettingsModalProps) {
  const [factors, setFactors] = useState<EnrolledTotpFactor[]>([]);
  const [loadingFactors, setLoadingFactors] = useState(false);

  const [enrolling, setEnrolling] = useState(false);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [qrCodeUri, setQrCodeUri] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const loadFactors = useCallback(async () => {
    const sb = getSupabaseClient();
    if (!sb || !userId) return;
    setLoadingFactors(true);
    try {
      const { data, error } = await sb.auth.mfa.listFactors();
      if (!error && data) {
        setFactors(data.totp ?? []);
      }
    } finally {
      setLoadingFactors(false);
    }
  }, [userId]);

  useEffect(() => {
    if (open && userId) {
      void loadFactors();
    }
  }, [open, userId, loadFactors]);

  if (!open) return null;

  const handleStartEnroll = async () => {
    const sb = getSupabaseClient();
    if (!sb) return;
    setEnrolling(true);
    setCodeError(null);
    try {
      const { data, error } = await sb.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'NextRate Authenticator',
      });
      if (error || !data) throw error ?? new Error('Unable to start 2FA');

      setPendingFactorId(data.id);
      setQrCodeUri(data.totp.qr_code);
      setManualSecret(data.totp.secret);
      setVerifyCode('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '2FA setup failed');
    } finally {
      setEnrolling(false);
    }
  };

  const handleConfirmEnroll = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = TotpVerifySchema.safeParse({ code: verifyCode });
    if (!parsed.success) {
      setCodeError(parsed.error.issues[0]?.message ?? 'Invalid 6-digit code');
      return;
    }

    const sb = getSupabaseClient();
    if (!sb || !pendingFactorId) return;

    setVerifying(true);
    setCodeError(null);
    try {
      const { error } = await sb.auth.mfa.challengeAndVerify({
        factorId: pendingFactorId,
        code: parsed.data.code,
      });
      if (error) throw error;

      toast.success('Two-Factor Authentication (2FA) enabled');
      setPendingFactorId(null);
      setQrCodeUri(null);
      setManualSecret(null);
      setVerifyCode('');
      await loadFactors();
    } catch (err) {
      setCodeError(
        err instanceof Error ? err.message : 'Verification code incorrect',
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleUnenroll = async (factorId: string) => {
    const sb = getSupabaseClient();
    if (!sb) return;
    const { error } = await sb.auth.mfa.unenroll({ factorId });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('2FA factor removed');
    await loadFactors();
  };

  const verifiedFactors = factors.filter((f) => f.status === 'verified');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="neu-card-lg relative max-h-[90vh] w-full max-w-lg overflow-y-auto bg-[#FFFDF7] p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings dialog"
          className="neu-btn absolute right-4 top-4 bg-[#FFE4E6] p-1.5 text-[#1A1A1A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#FACC15] px-2.5 py-1 text-[11px] font-bold uppercase text-[#1A1A1A]">
          <Shield className="h-3.5 w-3.5" />
          <span>Settings & Security</span>
        </div>

        <h2 className="font-display mt-3 text-xl font-bold uppercase text-[#1A1A1A]">
          Display Theme & 2FA Security
        </h2>

        {/* Theme & Contrast Selector */}
        <div className="mt-5 border-2 border-[#1A1A1A] bg-[#FFF8E7] p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#1A1A1A]">
            <Palette className="h-4 w-4 text-[#0369A1]" />
            <span>Theme & Contrast Mode</span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {(
              [
                { id: 'neubrutalism', label: 'Neubrutalism' },
                { id: 'obsidian', label: 'Obsidian Dark' },
                { id: 'oled', label: 'OLED Black' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onThemeChange(opt.id);
                  toast.success(`Theme switched to ${opt.label}`);
                }}
                className={`neu-btn py-2 text-[11px] font-bold uppercase ${
                  theme === opt.id
                    ? 'bg-[#0369A1] text-white'
                    : 'bg-[#FFFFFF] text-[#1A1A1A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Two-Factor Authentication (TOTP MFA) */}
        <div className="mt-4 border-2 border-[#1A1A1A] bg-[#FFFFFF] p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#1A1A1A]">
              <KeyRound className="h-4 w-4 text-[#047857]" />
              <span>Two-Factor Auth (TOTP)</span>
            </div>
            {verifiedFactors.length > 0 && (
              <span className="inline-flex items-center gap-1 border border-[#1A1A1A] bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                <CheckCircle2 className="h-3 w-3" />
                ACTIVE
              </span>
            )}
          </div>

          {!userId ? (
            <p className="mt-2 text-xs font-medium text-[#52525B]">
              Sign in to enroll an authenticator app (Google Authenticator /
              Authy) for 2FA protection.
            </p>
          ) : loadingFactors ? (
            <div className="mt-3 flex items-center gap-2 text-xs font-bold text-[#52525B]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Checking MFA status…</span>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {verifiedFactors.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between border-2 border-[#1A1A1A] bg-[#FFF8E7] px-3 py-2 text-xs font-bold"
                >
                  <span>{f.friendly_name || 'Authenticator App'}</span>
                  <button
                    type="button"
                    onClick={() => void handleUnenroll(f.id)}
                    className="neu-btn inline-flex items-center gap-1 bg-[#FFE4E6] px-2 py-1 text-[10px] text-[#BE123C]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Disable</span>
                  </button>
                </div>
              ))}

              {!qrCodeUri && verifiedFactors.length === 0 && (
                <button
                  type="button"
                  disabled={enrolling}
                  onClick={() => void handleStartEnroll()}
                  className="neu-btn flex w-full items-center justify-center gap-2 bg-[#84CC16] py-2 text-xs font-bold uppercase text-[#1A1A1A] disabled:opacity-50"
                >
                  {enrolling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Enable Authenticator 2FA</span>
                </button>
              )}

              {qrCodeUri && (
                <form onSubmit={handleConfirmEnroll} className="space-y-3">
                  <div className="flex flex-col items-center border-2 border-[#1A1A1A] bg-[#FFFDF7] p-3">
                    <img
                      src={qrCodeUri}
                      alt="Scan TOTP QR Code"
                      width={160}
                      height={160}
                      className="h-40 w-40 border border-[#1A1A1A] bg-white p-1"
                    />
                    {manualSecret && (
                      <p className="mt-2 break-all text-center text-[11px] font-bold text-[#52525B] tabular-nums">
                        Secret: <span className="text-[#1A1A1A]">{manualSecret}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={verifyCode}
                      onChange={(e) => {
                        setVerifyCode(e.target.value);
                        setCodeError(null);
                      }}
                      placeholder="Enter 6-digit code"
                      className={`neu-input w-full px-3 py-2 text-center text-sm font-bold tracking-widest tabular-nums ${
                        codeError ? 'border-[#DC2626]' : ''
                      }`}
                    />
                    {codeError && (
                      <p className="mt-1 text-[11px] font-bold text-[#DC2626]">
                        {codeError}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={verifying}
                    className="neu-btn flex w-full items-center justify-center gap-2 bg-[#0369A1] py-2 text-xs font-bold uppercase text-white disabled:opacity-50"
                  >
                    {verifying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Verify & Activate 2FA</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
