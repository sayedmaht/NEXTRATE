import { useMemo, useState } from 'react';
import type {
  Candle,
  StrategyExplainResponse,
  Timeframe,
  UserProfile,
} from '@nextrate/shared';
import {
  evaluateTraderPlaybook,
  type TraderStrategyEvaluation,
} from '@nextrate/shared/playbook';
import {
  Award,
  Check,
  Crown,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { fetchStrategyExplain } from '../lib/apiClient';
import {
  canUseFeature,
  incrementGuestStrategyExplainsToday,
} from '../lib/entitlements';

interface ProTradersPlaybookProps {
  symbol: string;
  timeframe: Timeframe;
  spotPrice: number;
  candles: Candle[];
  profile: UserProfile | null;
  accessToken: string | null;
  onUnlockPro: () => void;
  onOpenAuth?: (reason?: string) => void;
}

export function ProTradersPlaybook({
  symbol,
  timeframe,
  spotPrice,
  candles,
  profile,
  accessToken,
  onUnlockPro,
  onOpenAuth,
}: ProTradersPlaybookProps) {
  const playbookGate = canUseFeature(profile, 'trader_playbook');
  const [explainBump, setExplainBump] = useState(0);
  const explainGate = useMemo(
    () => canUseFeature(profile, 'strategy_explain'),
    [profile, explainBump],
  );

  const evaluations = useMemo(
    () => evaluateTraderPlaybook(candles),
    [candles],
  );

  const [explainingId, setExplainingId] = useState<string | null>(null);
  const [explanations, setExplanations] = useState<
    Record<string, StrategyExplainResponse>
  >({});

  const handleExplain = async (item: TraderStrategyEvaluation) => {
    if (!explainGate.allowed) {
      if (explainGate.requiresAuth && onOpenAuth) {
        onOpenAuth('Sign in free to unlock more scans or upgrade to Pro');
      } else {
        onUnlockPro();
      }
      return;
    }

    setExplainingId(item.id);
    try {
      const res = await fetchStrategyExplain(
        {
          symbol,
          timeframe,
          strategyId: item.id,
          traderName: item.traderName,
          strategyName: item.strategyName,
          status: item.status,
          spotPrice: spotPrice > 0 ? spotPrice : 1,
          rules: item.rules,
        },
        accessToken,
      );
      setExplanations((prev) => ({ ...prev, [item.id]: res }));
      if (!profile) {
        incrementGuestStrategyExplainsToday();
        setExplainBump((v) => v + 1);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to explain strategy';
      if (msg.includes('Sign in free') && !profile) {
        incrementGuestStrategyExplainsToday();
        setExplainBump((v) => v + 1);
      }
      toast.error(msg);
    } finally {
      setExplainingId(null);
    }
  };

  const matchingCount = evaluations.filter(
    (e) => e.status === 'MATCHING NOW',
  ).length;

  return (
    <div className="neu-card-lg relative overflow-hidden p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 border-2 border-[#111111] bg-[#FDE047] px-2 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
            <Award className="h-3.5 w-3.5" />
            <span>8 Real-Money Legends • $0 Rule Scanner</span>
          </div>
          <h3 className="font-display mt-1.5 text-lg font-bold uppercase text-[#111111]">
            🏆 Pro Traders&rsquo; Playbook • {symbol} ({timeframe})
          </h3>
        </div>

        <span className="border-2 border-[#111111] bg-[#DCFCE7] px-2.5 py-1 font-mono text-[11px] font-bold text-[#15803D]">
          {matchingCount}/8 MATCHING NOW
        </span>
      </div>

      {!explainGate.allowed && !profile && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-2 border-[#111111] bg-[#FDE047] px-3.5 py-2.5 shadow-[3px_3px_0px_#111111]">
          <span className="text-xs font-extrabold text-[#111111]">
            Sign in free to unlock more scans or upgrade to Pro
          </span>
          <div className="flex items-center gap-2">
            {onOpenAuth && (
              <button
                type="button"
                onClick={() =>
                  onOpenAuth(
                    'Sign in free to unlock more scans or upgrade to Pro',
                  )
                }
                className="neu-btn bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-bold uppercase text-[#111111]"
              >
                Sign In Free
              </button>
            )}
            <button
              type="button"
              onClick={onUnlockPro}
              className="neu-btn bg-[#0369A1] px-2.5 py-1 text-[11px] font-bold uppercase text-white"
            >
              Upgrade to Pro
            </button>
          </div>
        </div>
      )}

      <div
        className={`mt-4 grid gap-3.5 md:grid-cols-2 ${
          !playbookGate.allowed ? 'select-none blur-sm' : ''
        }`}
      >
        {evaluations.map((item) => {
          const statusStyle =
            item.status === 'MATCHING NOW'
              ? 'bg-[#DCFCE7] text-[#15803D]'
              : item.status === 'FORMING'
                ? 'bg-[#FDE047] text-[#111111]'
                : 'bg-[#F7F6F2] text-[#52525B]';

          const explanation = explanations[item.id];
          const isBusy = explainingId === item.id;

          return (
            <div
              key={item.id}
              className="flex flex-col justify-between border-2 border-[#111111] bg-[#FFFFFF] p-4 shadow-[4px_4px_0px_#111111]"
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="inline-block border border-[#111111] bg-[#BAE6FD] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#111111]">
                      {item.credentialBadge}
                    </span>
                    <h4 className="font-display mt-1 text-sm font-extrabold text-[#111111]">
                      {item.traderName}
                    </h4>
                    <div className="text-xs font-bold text-[#0369A1]">
                      {item.strategyName}
                    </div>
                  </div>

                  <span
                    className={`border-2 border-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusStyle}`}
                  >
                    {item.status}
                  </span>
                </div>

                {/* Rule Checklist */}
                <ul className="mt-3 space-y-1.5 border-y border-[#E4E4E7] py-2.5 text-[11px]">
                  {item.rules.map((r, i) => (
                    <li key={i} className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-bold text-[#111111]">
                        {r.passed ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                        ) : (
                          <X className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                        )}
                        <span>{r.label}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#52525B] tabular-nums">
                        {r.detail}
                      </span>
                    </li>
                  ))}
                </ul>

                <p className="mt-2.5 text-xs font-medium text-[#52525B]">
                  {item.plainSummary}
                </p>

                {/* On-Demand Simple-English AI Explanation */}
                {explanation && (
                  <div className="mt-3 space-y-2 border-2 border-[#111111] bg-[#FFFBEB] p-3 text-xs">
                    <div>
                      <strong className="uppercase text-[#111111]">
                        1. Who They Are &amp; Why It Worked:
                      </strong>{' '}
                      <span className="text-[#3F3F46]">{explanation.whoTheyAre}</span>
                    </div>
                    <div>
                      <strong className="uppercase text-[#111111]">
                        2. What&rsquo;s Happening Right Now:
                      </strong>{' '}
                      <span className="text-[#3F3F46]">
                        {explanation.whatsHappeningNow}
                      </span>
                    </div>
                    <div>
                      <strong className="uppercase text-[#111111]">
                        3. Simple Analogy:
                      </strong>{' '}
                      <span className="text-[#3F3F46]">
                        {explanation.simpleAnalogy}
                      </span>
                    </div>
                    <div>
                      <strong className="uppercase text-[#BE123C]">
                        4. #1 Beginner Trap to Avoid:
                      </strong>{' '}
                      <span className="text-[#3F3F46]">
                        {explanation.beginnerTrap}
                      </span>
                    </div>
                    <p className="border-t border-[#E4E4E7] pt-1.5 text-[10px] text-[#52525B]">
                      {explanation.disclaimer} ({explanation.modelUsed}
                      {explanation.cached ? ' • Cached' : ''})
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleExplain(item)}
                className="neu-btn mt-3 inline-flex w-full items-center justify-center gap-1.5 bg-[#FDE047] py-2 text-[11px] font-bold uppercase text-[#111111] disabled:opacity-50"
              >
                {isBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>
                  {isBusy ? 'Explaining…' : '✨ Explain in Simple Words'}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {!playbookGate.allowed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFDF7]/70 p-6 text-center">
          <div className="neu-card-lg max-w-md bg-[#FFFFFF] p-5">
            <h4 className="font-display text-base font-bold uppercase text-[#111111]">
              Unlock All 8 Legendary Trader Playbooks
            </h4>
            <p className="mt-1.5 text-xs font-medium text-[#52525B]">
              Evaluate Turtle Breakouts, Minervini VCP, Darvas Boxes, Raschke
              Holy Grail &amp; more live on every coin.
            </p>
            <button
              type="button"
              onClick={onUnlockPro}
              className="neu-btn mt-4 inline-flex items-center gap-1.5 bg-[#FDE047] px-4 py-2 text-xs font-bold uppercase text-[#111111]"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>[UNLOCK WITH PRO]</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
