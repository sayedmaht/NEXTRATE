import { useState } from 'react';
import type { FeatureFlagKey, FeatureFlags } from '@nextrate/shared';
import { Loader2, ShieldCheck, Sliders, X } from 'lucide-react';
import { toast } from 'sonner';
import { updateAdminFlag } from '../lib/apiClient';

interface AdminControlDrawerProps {
  open: boolean;
  onClose: () => void;
  flags: FeatureFlags;
  accessToken: string | null;
  onFlagsUpdated: (flags: FeatureFlags) => void;
}

const FLAG_META: Array<{
  key: FeatureFlagKey;
  label: string;
  description: string;
}> = [
  {
    key: 'ai_deep_desk',
    label: 'Deep 4-Agent AI Desk',
    description: 'Enable gpt-oss-120b multi-agent Deep Desk scans',
  },
  {
    key: 'ai_copilot_chat',
    label: 'AI Copilot Chat',
    description: 'Enable telemetry-grounded follow-up AI drawer',
  },
  {
    key: 'crowd_odds_widget',
    label: 'Polymarket Crowd Odds',
    description: 'Show prediction-market probability pulse cards',
  },
  {
    key: 'razorpay_billing',
    label: 'Razorpay Billing',
    description: 'Allow new Pro checkout order creation',
  },
  {
    key: 'maintenance_banner',
    label: 'Maintenance Banner',
    description: 'Show amber maintenance banner across all sessions',
  },
];

export function AdminControlDrawer({
  open,
  onClose,
  flags,
  accessToken,
  onFlagsUpdated,
}: AdminControlDrawerProps) {
  const [updatingKey, setUpdatingKey] = useState<FeatureFlagKey | null>(null);

  if (!open) return null;

  const handleToggle = async (key: FeatureFlagKey) => {
    if (!accessToken || updatingKey) return;
    const nextValue = !flags[key];
    setUpdatingKey(key);
    try {
      const updated = await updateAdminFlag(key, nextValue, accessToken);
      onFlagsUpdated(updated);
      toast.success(
        `${key} turned ${nextValue ? 'ON' : 'OFF'} across edge workers`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Flag update failed');
    } finally {
      setUpdatingKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/50 sm:items-stretch">
      <div
        data-lenis-prevent
        className="flex h-[82vh] w-full flex-col border-t-[3px] border-[#1A1A1A] bg-[#FFFDF7] p-5 shadow-[-6px_0_0_#1A1A1A] sm:h-full sm:max-w-md sm:border-l-[3px] sm:border-t-0"
      >
        <div className="flex items-center justify-between border-b-2 border-[#1A1A1A] pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#84CC16] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Admin Kill-Switch</span>
            </div>
            <h2 className="font-display mt-1.5 flex items-center gap-1.5 text-lg font-bold uppercase text-[#1A1A1A]">
              <Sliders className="h-4 w-4 text-[#3B82F6]" />
              <span>Runtime Feature Flags</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="neu-btn bg-[#FFE4E6] p-1.5 text-[#1A1A1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs font-medium text-[#52525B]">
          Toggle features ON or OFF live without redeploying. Edge cache updates
          within 30 seconds.
        </p>

        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {FLAG_META.map((item) => {
            const active = flags[item.key];
            const busy = updatingKey === item.key;

            return (
              <div
                key={item.key}
                className="neu-card flex items-center justify-between gap-3 p-3.5"
              >
                <div>
                  <div className="text-xs font-bold uppercase text-[#1A1A1A]">
                    {item.label}
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-[#52525B]">
                    {item.description}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggle(item.key)}
                  className={`neu-btn inline-flex min-w-[68px] items-center justify-center px-3 py-1.5 text-xs font-bold uppercase ${
                    active
                      ? 'bg-[#84CC16] text-[#1A1A1A]'
                      : 'bg-[#FFE4E6] text-[#BE123C]'
                  }`}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : active ? (
                    'ON'
                  ) : (
                    'OFF'
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
