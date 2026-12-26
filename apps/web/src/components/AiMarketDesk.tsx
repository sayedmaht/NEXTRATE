import {
  FREE_DAILY_QUICK_SCANS,
  GUEST_DAILY_QUICK_SCANS,
  type AgentRole,
  type BearAgentOutput,
  type BullAgentOutput,
  type DeskMode,
  type DeskReport,
  type QuantAgentOutput,
  type QuantTelemetry,
  type RiskVerdict,
  type UserProfile,
} from '@nextrate/shared';
import {
  AlertTriangle,
  BookmarkCheck,
  Bot,
  Crown,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { canUseFeature } from '../lib/entitlements';

export interface DeskStreamState {
  running: boolean;
  activeAgent: AgentRole | null;
  statusLabel: string;
  quant: QuantAgentOutput | null;
  bull: BullAgentOutput | null;
  bear: BearAgentOutput | null;
  verdict: RiskVerdict | null;
  report: DeskReport | null;
  error: string | null;
}

interface AiMarketDeskProps {
  symbol: string;
  telemetry: QuantTelemetry | null;
  mode: DeskMode;
  onModeChange: (mode: DeskMode) => void;
  deskState: DeskStreamState;
  profile: UserProfile | null;
  onRunDesk: () => void;
  onOpenProModal: () => void;
  onOpenAuth?: (reason?: string) => void;
  onSaveReport?: (report: DeskReport) => void;
  savingReport?: boolean;
  savedReportSuccess?: boolean;
}

export function AiMarketDesk({
  symbol,
  telemetry,
  mode,
  onModeChange,
  deskState,
  profile,
  onRunDesk,
  onOpenProModal,
  onOpenAuth,
  onSaveReport,
  savingReport,
  savedReportSuccess,
}: AiMarketDeskProps) {
  const quickGate = canUseFeature(profile, 'quick_scan');
  const deepGate = canUseFeature(profile, 'deep_desk');

  const handleModeClick = (nextMode: DeskMode) => {
    if (nextMode === 'deep' && !deepGate.allowed) {
      onOpenProModal();
      return;
    }
    onModeChange(nextMode);
  };

  return (
    <div className="neu-card-lg p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 border-2 border-[#1A1A1A] bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
            <Bot className="h-3.5 w-3.5 text-[#2563EB]" />
            <span>4-Agent AI Market Desk</span>
          </div>
          <h3 className="font-display mt-1.5 text-lg font-bold uppercase text-[#1A1A1A]">
            🔮 AI Debate • {symbol}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border-2 border-[#1A1A1A] bg-[#FFF8E7] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => handleModeClick('quick')}
              className={`px-2.5 py-1 font-bold transition ${
                mode === 'quick'
                  ? 'bg-[#3B82F6] text-white'
                  : 'text-[#52525B] hover:text-[#1A1A1A]'
              }`}
            >
              Quick Scan
            </button>
            <button
              type="button"
              onClick={() => handleModeClick('deep')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 font-bold transition ${
                mode === 'deep'
                  ? 'bg-[#84CC16] text-[#1A1A1A]'
                  : 'text-[#52525B] hover:text-[#1A1A1A]'
              }`}
            >
              <Crown className="h-3 w-3 text-[#CA8A04]" />
              <span>Deep Desk</span>
            </button>
          </div>

          <button
            type="button"
            disabled={deskState.running || !telemetry}
            onClick={onRunDesk}
            className="neu-btn inline-flex items-center gap-1.5 bg-[#FACC15] px-3.5 py-2 text-xs font-bold uppercase text-[#1A1A1A] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {deskState.running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{deskState.running ? 'Streaming…' : 'Run AI Desk'}</span>
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-[#52525B]">
        <span>
          {deepGate.allowed
            ? 'Pro / Admin Unlimited Access Active'
            : profile
              ? `Free Quick Scans remaining today: ${quickGate.remainingQuickScans ?? 0}/${FREE_DAILY_QUICK_SCANS}`
              : `Guest Quick Scans remaining today: ${quickGate.remainingQuickScans ?? 0}/${GUEST_DAILY_QUICK_SCANS}`}
        </span>
        {deskState.report && (
          <span className="tabular-nums text-[#1A1A1A]">
            Model: {deskState.report.modelUsed}
            {deskState.report.cached ? ' • Cached' : ''}
          </span>
        )}
      </div>

      {!quickGate.allowed && !profile && (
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
              onClick={onOpenProModal}
              className="neu-btn bg-[#0095FF] px-2.5 py-1 text-[11px] font-bold uppercase text-white"
            >
              Upgrade to Pro
            </button>
          </div>
        </div>
      )}

      {deskState.running && (
        <div className="mt-4 flex items-center gap-2.5 border-2 border-[#1A1A1A] bg-[#DBEAFE] px-3.5 py-2.5 text-xs font-bold text-[#1A1A1A]">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#2563EB]" />
          <span>{deskState.statusLabel || 'Convening 4-Agent AI Desk…'}</span>
        </div>
      )}

      {deskState.error && (
        <div className="mt-4 flex items-start gap-2.5 border-2 border-[#1A1A1A] bg-[#FFE4E6] px-3.5 py-3 text-xs font-bold text-[#BE123C]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{deskState.error}</span>
        </div>
      )}

      {deskState.verdict?.safetyMode && (
        <div className="animate-agent-reveal mt-4 border-2 border-[#1A1A1A] bg-[#FEF08A] p-3.5 shadow-[3px_3px_0_#1A1A1A]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1A1A1A]">
            <ShieldAlert className="h-4 w-4 text-[#CA8A04]" />
            <span>
              Safety Kill-Switch Active • {deskState.verdict.actionStatus}
            </span>
          </div>
          <p className="mt-1 text-xs font-medium leading-relaxed text-[#1A1A1A]">
            {deskState.verdict.safetyReason ??
              'Extreme volatility or Bull/Bear conflict detected. High-risk directional entries are discouraged.'}
          </p>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {deskState.quant && (
          <div className="animate-agent-reveal border-2 border-[#1A1A1A] bg-[#EFF6FF] p-3.5 shadow-[3px_3px_0_#1A1A1A]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase text-[#1D4ED8]">
                1. Quant Analyst
              </span>
              <span className="border border-[#1A1A1A] bg-[#FFFFFF] px-2 py-0.5 text-[10px] font-bold text-[#1A1A1A]">
                {deskState.quant.technicalBias}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-bold text-[#1A1A1A]">
              {deskState.quant.headline}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
              {deskState.quant.summary}
            </p>
            <ul className="mt-2 space-y-1 text-[11px] font-medium text-[#52525B]">
              {deskState.quant.keyObservations.map((obs, idx) => (
                <li key={idx}>• {obs}</li>
              ))}
            </ul>
          </div>
        )}

        {deskState.bull && (
          <div className="animate-agent-reveal border-2 border-[#1A1A1A] bg-[#F0FDF4] p-3.5 shadow-[3px_3px_0_#1A1A1A]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-[#15803D]">
                <TrendingUp className="h-3.5 w-3.5" />
                2. Bull Catalyst
              </span>
              <span className="tabular-nums text-[11px] font-bold text-[#15803D]">
                Target {deskState.bull.upsideTarget.toLocaleString()}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-bold text-[#1A1A1A]">
              {deskState.bull.headline}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
              {deskState.bull.catalystThesis}
            </p>
            <p className="mt-2 border border-[#1A1A1A] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] font-bold text-[#15803D]">
              Trigger: {deskState.bull.entryTrigger}
            </p>
          </div>
        )}

        {deskState.bear && (
          <div className="animate-agent-reveal border-2 border-[#1A1A1A] bg-[#FFF1F2] p-3.5 shadow-[3px_3px_0_#1A1A1A]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-[#BE123C]">
                <TrendingDown className="h-3.5 w-3.5" />
                3. Bear Skeptic
              </span>
              <span className="tabular-nums text-[11px] font-bold text-[#BE123C]">
                Risk {deskState.bear.downsideRiskLevel.toLocaleString()}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-bold text-[#1A1A1A]">
              {deskState.bear.headline}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
              {deskState.bear.skepticThesis}
            </p>
            <ul className="mt-2 space-y-1 text-[11px] font-medium text-[#BE123C]">
              {deskState.bear.exhaustionSignals.map((sig, idx) => (
                <li key={idx}>• {sig}</li>
              ))}
            </ul>
          </div>
        )}

        {deskState.verdict && (
          <div className="animate-agent-reveal border-2 border-[#1A1A1A] bg-[#FEFCE8] p-3.5 shadow-[3px_3px_0_#1A1A1A]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-[#1A1A1A]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#3B82F6]" />
                4. Chief Risk Officer
              </span>
              <span className="border border-[#1A1A1A] bg-[#FACC15] px-2 py-0.5 text-[11px] font-bold text-[#1A1A1A] tabular-nums">
                {deskState.verdict.bias} • {deskState.verdict.conviction}%
              </span>
            </div>
            <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#1A1A1A]">
              {deskState.verdict.executiveSummary}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] font-bold tabular-nums">
              <div className="border border-[#1A1A1A] bg-[#DBEAFE] px-2 py-1 text-[#1D4ED8]">
                Target: {deskState.verdict.levels.target.toLocaleString()}
              </div>
              <div className="border border-[#1A1A1A] bg-[#FEF08A] px-2 py-1 text-[#854D0E]">
                Resist: {deskState.verdict.levels.resistance.toLocaleString()}
              </div>
              <div className="border border-[#1A1A1A] bg-[#DCFCE7] px-2 py-1 text-[#15803D]">
                Support: {deskState.verdict.levels.support.toLocaleString()}
              </div>
              <div className="border border-[#1A1A1A] bg-[#FFE4E6] px-2 py-1 text-[#BE123C]">
                Invalid: {deskState.verdict.levels.invalidation.toLocaleString()}
              </div>
            </div>

            {deskState.report && onSaveReport && (
              <button
                type="button"
                disabled={savingReport || savedReportSuccess}
                onClick={() => onSaveReport(deskState.report!)}
                className="neu-btn mt-3 inline-flex w-full items-center justify-center gap-1.5 bg-[#FFFFFF] py-1.5 text-xs font-bold uppercase text-[#1A1A1A] disabled:opacity-60"
              >
                <BookmarkCheck className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>
                  {savedReportSuccess
                    ? 'Saved to Cloud Reports'
                    : savingReport
                      ? 'Saving…'
                      : 'Save Report to Cloud'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {!deskState.running && !deskState.quant && !deskState.error && (
        <div className="mt-4 border-2 border-dashed border-[#1A1A1A] bg-[#FFF8E7] p-5 text-center text-xs font-medium text-[#52525B]">
          Click <strong className="text-[#1A1A1A]">Run AI Desk</strong> to stream
          a real-time 4-Agent debate grounded in live RSI, MACD, SuperTrend,
          Bollinger Bands, and ATR telemetry—with levels auto-plotted onto the
          chart.
        </div>
      )}

      <p className="mt-4 border-t-2 border-[#1A1A1A] pt-3 text-[11px] font-medium text-[#52525B]">
        AI Market Desk output is for informational and educational analysis only
        — not financial advice.
      </p>
    </div>
  );
}
