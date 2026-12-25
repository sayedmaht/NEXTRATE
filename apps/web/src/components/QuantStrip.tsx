import type { QuantTelemetry } from '@nextrate/shared';
import { Activity, Gauge, TrendingDown, TrendingUp, Waves } from 'lucide-react';

interface QuantStripProps {
  telemetry: QuantTelemetry | null;
}

export function QuantStrip({ telemetry }: QuantStripProps) {
  if (!telemetry || telemetry.candleCount === 0) {
    return (
      <div className="glass-card rounded-2xl p-3 text-xs text-slate-400">
        Computing real-time RSI, MACD, EMA & Volatility telemetry…
      </div>
    );
  }

  const regimeColor =
    telemetry.regime === 'Trending Up'
      ? 'text-emerald-400 border-emerald-500/25 bg-emerald-500/10'
      : telemetry.regime === 'Trending Down'
        ? 'text-rose-400 border-rose-500/25 bg-rose-500/10'
        : telemetry.regime === 'Extreme Volatility'
          ? 'text-amber-300 border-amber-500/30 bg-amber-500/15'
          : 'text-sky-300 border-sky-500/25 bg-sky-500/10';

  const rsiColor =
    telemetry.rsiZone === 'Overbought'
      ? 'text-rose-400'
      : telemetry.rsiZone === 'Oversold'
        ? 'text-emerald-400'
        : 'text-slate-100';

  const macdPositive = (telemetry.macd.histogram ?? 0) >= 0;

  return (
    <div className="glass-card grid grid-cols-2 gap-2.5 rounded-2xl p-3 sm:grid-cols-4">
      {/* Regime */}
      <div className="flex flex-col justify-between rounded-xl bg-white/[0.03] px-3 py-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Activity className="h-3.5 w-3.5 text-sky-400" />
          <span>Market Regime</span>
        </div>
        <div className="mt-1">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${regimeColor}`}
          >
            {telemetry.regime === 'Trending Up' && (
              <TrendingUp className="h-3 w-3" />
            )}
            {telemetry.regime === 'Trending Down' && (
              <TrendingDown className="h-3 w-3" />
            )}
            {telemetry.regime}
          </span>
        </div>
      </div>

      {/* RSI */}
      <div className="flex flex-col justify-between rounded-xl bg-white/[0.03] px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <Gauge className="h-3.5 w-3.5 text-sky-400" />
            RSI (14)
          </span>
          <span className="text-[10px] uppercase tracking-wider text-slate-500">
            {telemetry.rsiZone}
          </span>
        </div>
        <div className={`mt-1 text-sm font-semibold tabular-nums ${rsiColor}`}>
          {telemetry.rsi14 !== null ? telemetry.rsi14.toFixed(2) : '—'}
        </div>
      </div>

      {/* MACD & EMA Stack */}
      <div className="flex flex-col justify-between rounded-xl bg-white/[0.03] px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>MACD Hist</span>
          <span className="text-[10px] text-slate-500">
            EMA {telemetry.emaStack}
          </span>
        </div>
        <div
          className={`mt-1 text-sm font-semibold tabular-nums ${
            macdPositive ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {telemetry.macd.histogram !== null
            ? `${macdPositive ? '+' : ''}${telemetry.macd.histogram.toFixed(4)}`
            : '—'}
        </div>
      </div>

      {/* Volatility ATR% */}
      <div className="flex flex-col justify-between rounded-xl bg-white/[0.03] px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <Waves className="h-3.5 w-3.5 text-amber-400" />
            ATR %
          </span>
          <span className="text-[10px] text-slate-500">
            BB {telemetry.bollinger.bandwidthPercent?.toFixed(2) ?? '—'}%
          </span>
        </div>
        <div
          className={`mt-1 text-sm font-semibold tabular-nums ${
            (telemetry.atrPercent ?? 0) >= 3.5
              ? 'text-amber-300'
              : 'text-slate-100'
          }`}
        >
          {telemetry.atrPercent !== null
            ? `${telemetry.atrPercent.toFixed(2)}%`
            : '—'}
        </div>
      </div>
    </div>
  );
}
