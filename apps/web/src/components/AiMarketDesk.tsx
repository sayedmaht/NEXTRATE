import type {
  AgentRole,
  BearAgentOutput,
  BullAgentOutput,
  DeskMode,
  DeskReport,
  QuantAgentOutput,
  QuantTelemetry,
  RiskVerdict,
  UserProfile,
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
    <div className="glass-card rounded-3xl p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-sky-400" />
            <span className="text-[11px] font-semibold uppercase tracking-widest text-sky-400">
              4-Agent AI Market Desk
            </span>
          </div>
          <h3 className="font-display mt-0.5 text-lg font-bold text-white">
            Institutional Debate • {symbol}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-white/10 bg-black/40 p-1 text-xs">
            <button
              type="button"
              onClick={() => handleModeClick('quick')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === 'quick'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Quick Scan
            </button>
            <button
              type="button"
              onClick={() => handleModeClick('deep')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                mode === 'deep'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Crown className="h-3 w-3 text-amber-400" />
              <span>Deep Desk</span>
            </button>
          </div>

          <button
            type="button"
            disabled={deskState.running || !telemetry}
            onClick={onRunDesk}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.3)] transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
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

      {/* Quota Pill */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          {deepGate.allowed
            ? 'Pro / Admin Unlimited Access Active'
            : `Free Quick Scans remaining today: ${quickGate.remainingQuickScans ?? 0}/3`}
        </span>
        {deskState.report && (
          <span className="tabular-nums text-slate-500">
            Model: {deskState.report.modelUsed}
            {deskState.report.cached ? ' • Cached' : ''}
          </span>
        )}
      </div>

      {/* Live streaming progress indicator */}
      {deskState.running && (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-sky-400/25 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-400" />
          <span>{deskState.statusLabel || 'Convening 4-Agent AI Desk…'}</span>
        </div>
      )}

      {deskState.error && (
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{deskState.error}</span>
        </div>
      )}

      {/* Safety Kill-Switch Banner (NoFx Volatility Circuit Breaker) */}
      {deskState.verdict?.safetyMode && (
        <div className="animate-agent-reveal mt-4 rounded-2xl border border-amber-400/40 bg-amber-500/15 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            <span>
              Safety Kill-Switch Active • {deskState.verdict.actionStatus}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-amber-100/90">
            {deskState.verdict.safetyReason ??
              'Extreme volatility or Bull/Bear conflict detected. High-risk directional entries are discouraged.'}
          </p>
        </div>
      )}

      {/* 4-Agent Cards */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {/* 1. Quant Analyst */}
        {deskState.quant && (
          <div className="animate-agent-reveal rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                1. Quant Analyst
              </span>
              <span className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                {deskState.quant.technicalBias}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-semibold text-white">
              {deskState.quant.headline}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {deskState.quant.summary}
            </p>
            <ul className="mt-2 space-y-1 text-[11px] text-slate-400">
              {deskState.quant.keyObservations.map((obs, idx) => (
                <li key={idx}>• {obs}</li>
              ))}
            </ul>
          </div>
        )}

        {/* 2. Bull Catalyst */}
        {deskState.bull && (
          <div className="animate-agent-reveal rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                <TrendingUp className="h-3.5 w-3.5" />
                2. Bull Catalyst
              </span>
              <span className="tabular-nums text-[11px] font-semibold text-emerald-300">
                Target {deskState.bull.upsideTarget.toLocaleString()}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-semibold text-white">
              {deskState.bull.headline}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {deskState.bull.catalystThesis}
            </p>
            <p className="mt-2 rounded-lg bg-black/30 px-2.5 py-1.5 text-[11px] text-emerald-200">
              Trigger: {deskState.bull.entryTrigger}
            </p>
          </div>
        )}

        {/* 3. Bear Skeptic */}
        {deskState.bear && (
          <div className="animate-agent-reveal rounded-2xl border border-rose-500/20 bg-rose-500/[0.05] p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-rose-400">
                <TrendingDown className="h-3.5 w-3.5" />
                3. Bear Skeptic
              </span>
              <span className="tabular-nums text-[11px] font-semibold text-rose-300">
                Risk {deskState.bear.downsideRiskLevel.toLocaleString()}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-semibold text-white">
              {deskState.bear.headline}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {deskState.bear.skepticThesis}
            </p>
            <ul className="mt-2 space-y-1 text-[11px] text-rose-200/80">
              {deskState.bear.exhaustionSignals.map((sig, idx) => (
                <li key={idx}>• {sig}</li>
              ))}
            </ul>
          </div>
        )}

        {/* 4. Chief Risk Officer */}
        {deskState.verdict && (
          <div className="animate-agent-reveal rounded-2xl border border-sky-400/25 bg-sky-500/[0.07] p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                4. Chief Risk Officer
              </span>
              <span className="tabular-nums text-[11px] font-bold text-white">
                {deskState.verdict.bias} • {deskState.verdict.conviction}%
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
              {deskState.verdict.executiveSummary}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
              <div className="rounded-lg bg-black/30 px-2 py-1 text-sky-300">
                Target: {deskState.verdict.levels.target.toLocaleString()}
              </div>
              <div className="rounded-lg bg-black/30 px-2 py-1 text-amber-300">
                Resist: {deskState.verdict.levels.resistance.toLocaleString()}
              </div>
              <div className="rounded-lg bg-black/30 px-2 py-1 text-emerald-300">
                Support: {deskState.verdict.levels.support.toLocaleString()}
              </div>
              <div className="rounded-lg bg-black/30 px-2 py-1 text-rose-300">
                Invalid: {deskState.verdict.levels.invalidation.toLocaleString()}
              </div>
            </div>

            {deskState.report && onSaveReport && (
              <button
                type="button"
                disabled={savingReport || savedReportSuccess}
                onClick={() => onSaveReport(deskState.report!)}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-60"
              >
                <BookmarkCheck className="h-3.5 w-3.5 text-sky-400" />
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

      {!deskState.running &&
        !deskState.quant &&
        !deskState.error && (
          <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-black/20 p-5 text-center text-xs text-slate-400">
            Click <strong className="text-white">Run AI Desk</strong> to stream
            a real-time 4-Agent debate grounded in live RSI, MACD, SuperTrend,
            Bollinger Bands, and ATR telemetry—with levels auto-plotted onto the
            chart.
          </div>
        )}

      {/* Mandatory Compliance Footer */}
      <p className="mt-4 border-t border-white/[0.06] pt-3 text-[11px] text-slate-500">
        AI Market Desk output is for informational and educational analysis only
        — not financial advice.
      </p>
    </div>
  );
}
