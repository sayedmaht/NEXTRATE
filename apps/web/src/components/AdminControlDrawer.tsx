import { useEffect, useState } from 'react';
import type { FeatureFlagKey, FeatureFlags } from '@nextrate/shared';
import {
  Activity,
  Cpu,
  Loader2,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  fetchAdminStats,
  updateAdminFlag,
  type AdminStatsResponse,
} from '../lib/apiClient';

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
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);

  useEffect(() => {
    if (!open || !accessToken) return;
    void fetchAdminStats(accessToken)
      .then(setStats)
      .catch(() => null);
  }, [open, accessToken]);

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
        className="flex h-[84vh] w-full flex-col border-t-[3px] border-[#1A1A1A] bg-[#FFFDF7] p-5 shadow-[-6px_0_0_#1A1A1A] sm:h-full sm:max-w-md sm:border-l-[3px] sm:border-t-0"
      >
        <div className="flex items-center justify-between border-b-2 border-[#1A1A1A] pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#FDE047] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>★ Admin Control Panel</span>
            </div>
            <h2 className="font-display mt-1.5 flex items-center gap-1.5 text-lg font-bold uppercase text-[#1A1A1A]">
              <Sliders className="h-4 w-4 text-[#0369A1]" />
              <span>Flags & AI Credit Savings</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Panel"
            className="neu-btn bg-[#FFE4E6] p-1.5 text-[#1A1A1A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          {/* AI Credit-Slasher Savings Telemetry */}
          {stats && (
            <div className="neu-card bg-[#EFF6FF] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-[#1A1A1A]">
                  <Cpu className="h-4 w-4 text-[#0369A1]" />
                  <span>Credit-Slasher Gateway</span>
                </span>
                <span className="border border-[#1A1A1A] bg-[#84CC16] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1A1A1A] tabular-nums">
                  {stats.aiCredits.savedPercent}% CACHE SAVED
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] font-bold tabular-nums">
                <div className="border border-[#1A1A1A] bg-[#FFFFFF] p-2">
                  <div className="text-[#52525B]">CACHE HITS</div>
                  <div className="text-sm text-[#047857]">
                    {stats.aiCredits.cacheHits}
                  </div>
                </div>
                <div className="border border-[#1A1A1A] bg-[#FFFFFF] p-2">
                  <div className="text-[#52525B]">IN-FLIGHT DEDUPED</div>
                  <div className="text-sm text-[#0369A1]">
                    {stats.aiCredits.dedupedHits}
                  </div>
                </div>
                <div className="border border-[#1A1A1A] bg-[#FFFFFF] p-2">
                  <div className="text-[#52525B]">UPSTREAM CALLS</div>
                  <div className="text-sm text-[#1A1A1A]">
                    {stats.aiCredits.upstreamCalls}
                  </div>
                </div>
                <div className="border border-[#1A1A1A] bg-[#FFFFFF] p-2">
                  <div className="text-[#52525B]">MATH FALLBACKS</div>
                  <div className="text-sm text-[#CA8A04]">
                    {stats.aiCredits.deterministicFallbacks}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-bold uppercase">
                {Object.entries(stats.providers).map(([name, ok]) => (
                  <span
                    key={name}
                    className={`inline-flex items-center gap-1 border border-[#1A1A1A] px-1.5 py-0.5 ${
                      ok ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#F7F6F2] text-[#52525B]'
                    }`}
                  >
                    <Activity className="h-2.5 w-2.5" />
                    {name}: {ok ? 'ON' : 'OFF'}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Runtime Feature Flags */}
          <div className="space-y-2.5">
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
    </div>
  );
}
