import { useState } from 'react';
import { PRO_PLANS } from '@nextrate/shared';
import { Check, Crown, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  createRazorpayOrder,
  verifyRazorpayPayment,
} from '../lib/apiClient';

interface ProUpgradeModalProps {
  open: boolean;
  accessToken: string | null;
  userEmail: string | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onUpgraded: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function ProUpgradeModal({
  open,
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
    if (!accessToken) {
      onClose();
      onRequireAuth();
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const order = await createRazorpayOrder(selectedPlan, accessToken);
      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout SDK.');
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'NextRate AI Pro',
        description: PRO_PLANS[selectedPlan].label,
        order_id: order.orderId,
        prefill: userEmail ? { email: userEmail } : undefined,
        theme: { color: '#38BDF8' },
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
              accessToken,
            );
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
      rzp.open();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start Razorpay checkout',
      );
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="glass-card-elevated relative w-full max-w-lg rounded-3xl p-6">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
          <Crown className="h-3.5 w-3.5" />
          <span>NextRate AI Pro</span>
        </div>

        <h2 className="font-display mt-3 text-2xl font-bold text-white">
          Unlock Full 4-Agent Institutional Desk
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Free users keep unlimited Converter, Pro Charts & Quant Telemetry + 3
          Quick AI Scans/day. Pro unlocks the full engine.
        </p>

        {/* Plan Selector */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSelectedPlan('pro_monthly')}
            className={`rounded-2xl border p-3.5 text-left transition ${
              selectedPlan === 'pro_monthly'
                ? 'border-sky-400 bg-sky-500/15'
                : 'border-white/10 bg-white/5 hover:bg-white/10'
            }`}
          >
            <span className="text-xs font-semibold text-slate-300">
              Pro Monthly
            </span>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">
              ₹499<span className="text-xs font-normal text-slate-400">/mo</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedPlan('pro_annual')}
            className={`rounded-2xl border p-3.5 text-left transition ${
              selectedPlan === 'pro_annual'
                ? 'border-emerald-400 bg-emerald-500/15'
                : 'border-white/10 bg-white/5 hover:bg-white/10'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                Pro Annual
              </span>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                SAVE 33%
              </span>
            </div>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">
              ₹3,999
              <span className="text-xs font-normal text-slate-400">/yr</span>
            </div>
          </button>
        </div>

        {/* Comparison */}
        <ul className="mt-5 space-y-2 text-xs text-slate-200">
          {[
            'Unlimited Deep 4-Agent AI Desk scans (gpt-oss-120b)',
            'Unlimited Telemetry-Grounded Copilot chat',
            'Unlimited Cloud Price Alerts & Watchlist sync',
            'Cloud Saved AI Market Desk Reports archive',
          ].map((perk) => (
            <li key={perk} className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{perk}</span>
            </li>
          ))}
        </ul>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={handleCheckout}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-400 to-emerald-400 py-3 text-sm font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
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
      </div>
    </div>
  );
}
