import { useState } from 'react';
import { PRO_PLANS } from '@nextrate/shared';
import { Check, Crown, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  createRazorpayOrder,
  verifyRazorpayPayment,
} from '../lib/apiClient';
import { notify } from '../lib/notify';
import { loadRazorpayCheckout } from '../lib/razorpayLoader';
import { getSupabaseClient, initSupabase } from '../lib/supabase';

interface ProUpgradeModalProps {
  open: boolean;
  isAdmin?: boolean;
  accessToken: string | null;
  userEmail: string | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onUpgraded: () => void;
}

export function ProUpgradeModal({
  open,
  isAdmin = false,
  accessToken,
  userEmail,
  onClose,
  onRequireAuth,
  onUpgraded,
}: ProUpgradeModalProps) {
  const [selectedPlan, setSelectedPlan] = useState<'pro_monthly' | 'pro_annual'>(
    'pro_monthly',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleCheckout = async () => {
    if (isAdmin) {
      notify.success('Admin access already unlocks all Pro features.');
      onClose();
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let token = accessToken;
      let resolvedEmail = userEmail;

      const sb = getSupabaseClient() ?? (await initSupabase());
      if (sb) {
        const { data } = await sb.auth.getSession();
        if (data.session?.access_token) {
          token = data.session.access_token;
          resolvedEmail = data.session.user.email ?? resolvedEmail;
        }
      }

      if (!token) {
        setLoading(false);
        onClose();
        onRequireAuth();
        return;
      }

      const order = await createRazorpayOrder(selectedPlan, token);
      const loaded = await loadRazorpayCheckout();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout SDK.');
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount ?? order.amountPaise,
        currency: order.currency,
        name: 'NextRate AI',
        description: `NextRate ${PRO_PLANS[selectedPlan].label}`,
        order_id: order.orderId,
        prefill: resolvedEmail ? { email: resolvedEmail } : undefined,
        theme: { color: '#0369A1' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await verifyRazorpayPayment(
              {
                ...response,
                planId: selectedPlan,
              },
              token,
            );
            notify.success('NextRate AI Pro unlocked! Enjoy unlimited Deep Desk.');
            onUpgraded();
            onClose();
          } catch (verifyErr) {
            setError(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment verification failed',
            );
          } finally {
            setLoading(false);
          }
        },
        modal: {
          ondismiss: () => setLoading(false),
        },
      });

      rzp.on?.('payment.failed', (failure) => {
        const desc =
          failure?.error?.description ||
          failure?.error?.reason ||
          'Payment failed inside Razorpay Checkout.';
        setError(desc);
        setLoading(false);
      });

      rzp.open();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start Razorpay checkout',
      );
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="neu-card-lg relative w-full max-w-lg bg-[#FFFDF7] p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Pro upgrade modal"
          className="neu-btn absolute right-4 top-4 bg-[#FFE4E6] p-1.5 text-[#1A1A1A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#FACC15] px-3 py-1 text-[11px] font-bold uppercase text-[#1A1A1A]">
          <Crown className="h-3.5 w-3.5" />
          <span>NextRate AI Pro</span>
        </div>

        <h2 className="font-display mt-3 text-2xl font-bold uppercase text-[#1A1A1A]">
          Unlock Full 4-Agent AI Desk
        </h2>
        <p className="mt-1 text-xs font-medium text-[#52525B]">
          Free users get unlimited Converter, Pro Charts & Quant Telemetry + 3
          Quick AI Scans/day. Pro unlocks unlimited Deep Desk & Alerts.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSelectedPlan('pro_monthly')}
            className={`neu-btn p-3.5 text-left ${
              selectedPlan === 'pro_monthly'
                ? 'bg-[#DBEAFE]'
                : 'bg-[#FFFFFF]'
            }`}
          >
            <span className="text-xs font-bold uppercase text-[#1A1A1A]">
              Pro Monthly
            </span>
            <div className="mt-1 text-xl font-bold text-[#1A1A1A] tabular-nums">
              ₹499<span className="text-xs font-normal text-[#52525B]">/mo</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedPlan('pro_annual')}
            className={`neu-btn p-3.5 text-left ${
              selectedPlan === 'pro_annual'
                ? 'bg-[#DCFCE7]'
                : 'bg-[#FFFFFF]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#1A1A1A]">
                Pro Annual
              </span>
              <span className="border border-[#1A1A1A] bg-[#FACC15] px-1.5 py-0.5 text-[10px] font-bold text-[#1A1A1A]">
                -33%
              </span>
            </div>
            <div className="mt-1 text-xl font-bold text-[#1A1A1A] tabular-nums">
              ₹3,999
              <span className="text-xs font-normal text-[#52525B]">/yr</span>
            </div>
          </button>
        </div>

        <ul className="mt-5 space-y-2 text-xs font-bold text-[#1A1A1A]">
          {[
            'Unlimited Deep 4-Agent AI Desk scans (gpt-oss-120b)',
            'Unlimited Telemetry-Grounded Copilot chat',
            'Unlimited Cloud Price Alerts & Watchlist sync',
            'Cloud Saved AI Market Desk Reports archive',
          ].map((perk) => (
            <li key={perk} className="flex items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center border-2 border-[#1A1A1A] bg-[#84CC16]">
                <Check className="h-3 w-3 text-[#1A1A1A]" />
              </span>
              <span>{perk}</span>
            </li>
          ))}
        </ul>

        {error && (
          <div className="mt-4 border-2 border-[#1A1A1A] bg-[#FFE4E6] px-3 py-2 text-xs font-bold text-[#BE123C]">
            {error}
          </div>
        )}

        {isAdmin ? (
          <div className="mt-5 border-2 border-[#1A1A1A] bg-[#DCFCE7] p-4 text-center">
            <div className="font-display text-sm font-bold uppercase text-[#15803D]">
              ★ ADMIN • PRO UNLOCKED
            </div>
            <p className="mt-1 text-xs font-medium text-[#1A1A1A]">
              Razorpay billing is bypassed for Admin accounts. All 7 Pro
              features and Deep AI Desk are active.
            </p>
          </div>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={handleCheckout}
            className="neu-btn mt-5 flex w-full items-center justify-center gap-2 bg-[#0369A1] py-3 text-sm font-bold uppercase text-white disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            <span>
              {accessToken
                ? 'Continue to Razorpay Checkout'
                : 'Sign In to Upgrade to Pro'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
