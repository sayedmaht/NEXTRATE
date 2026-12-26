import {
  FREE_DAILY_QUICK_SCANS,
  FREE_DAILY_STRATEGY_EXPLAINS,
  GUEST_DAILY_QUICK_SCANS,
  type FeatureGateResult,
  type FeatureKey,
  type UserProfile,
} from '@nextrate/shared';

const GUEST_SCAN_STORAGE_KEY = 'nextrate_guest_quick_scans_v2';
const GUEST_EXPLAIN_STORAGE_KEY = 'nextrate_guest_strategy_explains_v2';

interface GuestScanBucket {
  date: string;
  count: number;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getGuestQuickScansUsedToday(): number {
  try {
    const raw = localStorage.getItem(GUEST_SCAN_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as GuestScanBucket;
    return parsed.date === todayUtc() ? parsed.count : 0;
  } catch {
    return 0;
  }
}

export function incrementGuestQuickScansToday(): number {
  const next = getGuestQuickScansUsedToday() + 1;
  try {
    localStorage.setItem(
      GUEST_SCAN_STORAGE_KEY,
      JSON.stringify({ date: todayUtc(), count: next }),
    );
  } catch {
    // Ignore storage failures
  }
  return next;
}

export function incrementGuestStrategyExplainsToday(): number {
  let current = 0;
  try {
    const raw = localStorage.getItem(GUEST_EXPLAIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GuestScanBucket;
      current = parsed.date === todayUtc() ? parsed.count : 0;
    }
    const next = current + 1;
    localStorage.setItem(
      GUEST_EXPLAIN_STORAGE_KEY,
      JSON.stringify({ date: todayUtc(), count: next }),
    );
    return next;
  } catch {
    return current + 1;
  }
}

export function hasProOrAdminAccess(profile: UserProfile | null): boolean {
  if (!profile) return false;
  if (profile.is_admin) return true;
  if (profile.plan !== 'pro') return false;
  if (!profile.pro_expires_at) return true;
  return new Date(profile.pro_expires_at).getTime() > Date.now();
}

export function canUseFeature(
  profile: UserProfile | null,
  feature: FeatureKey,
): FeatureGateResult {
  if (hasProOrAdminAccess(profile)) {
    return { allowed: true, remainingQuickScans: 9999 };
  }

  switch (feature) {
    case 'quick_scan': {
      const limit = profile ? FREE_DAILY_QUICK_SCANS : GUEST_DAILY_QUICK_SCANS;
      const used = profile
        ? profile.last_scan_date === todayUtc()
          ? profile.daily_ai_scans
          : 0
        : getGuestQuickScansUsedToday();
      const remaining = Math.max(0, limit - used);
      return remaining > 0
        ? { allowed: true, remainingQuickScans: remaining }
        : {
            allowed: false,
            remainingQuickScans: 0,
            requiresAuth: !profile,
            requiresPro: true,
            reason: !profile
              ? 'Sign in free to unlock more scans or upgrade to Pro'
              : `You've used all ${FREE_DAILY_QUICK_SCANS} free Quick AI Scans today. Upgrade to Pro for unlimited scans.`,
          };
    }

    case 'trader_playbook':
      return { allowed: true };

    case 'deep_desk':
    case 'mtf_matrix':
    case 'pro_screener':
    case 'batch_converter':
    case 'risk_backtester':
    case 'portfolio_tracker':
    case 'cloud_alerts':
      return {
        allowed: false,
        requiresAuth: !profile,
        requiresPro: true,
        reason: 'This feature is unlocked with NextRate AI Pro.',
      };

    case 'strategy_explain': {
      let used = 0;
      try {
        const raw = localStorage.getItem(GUEST_EXPLAIN_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as GuestScanBucket;
          used = parsed.date === todayUtc() ? parsed.count : 0;
        }
      } catch {
        used = 0;
      }
      const remaining = Math.max(0, FREE_DAILY_STRATEGY_EXPLAINS - used);
      return remaining > 0
        ? { allowed: true, remainingQuickScans: remaining }
        : {
            allowed: false,
            remainingQuickScans: 0,
            requiresAuth: !profile,
            requiresPro: true,
            reason: !profile
              ? 'Sign in free to unlock more scans or upgrade to Pro'
              : `You've used your ${FREE_DAILY_STRATEGY_EXPLAINS} free Simple-English Strategy Explainer today. Upgrade to Pro for unlimited explainers.`,
          };
    }

    case 'saved_reports':
      return {
        allowed: false,
        requiresAuth: !profile,
        requiresPro: true,
        reason: 'Cloud Saved AI Reports require NextRate Pro.',
      };

    case 'unlimited_alerts':
      return {
        allowed: false,
        requiresAuth: !profile,
        requiresPro: true,
        reason: 'Unlimited Price Alerts require NextRate Pro.',
      };

    case 'copilot_chat':
      return { allowed: true };
  }
}
