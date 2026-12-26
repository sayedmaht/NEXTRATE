import type { QuantTelemetry } from '@nextrate/shared';
import { Activity, Gauge, TrendingDown, TrendingUp, Waves } from 'lucide-react';

interface QuantStripProps {
  telemetry: QuantTelemetry | null;
}

export function QuantStrip({ telemetry }: QuantStripProps) {
  if (!telemetry || telemetry.candleCount === 0) {
    return (
      <div className="neu-card p-3.5 text-xs font-semibold text-[#52525B]">
        Computing real-time RSI, MACD, EMA & Volatility telemetry…
      </div>
    );
  }

  const regimeBadge =
    telemetry.regime === 'Trending Up'
      ? 'bg-[#DCFCE7] text-[#15803D]'
      : telemetry.regime === 'Trending Down'
        ? 'bg-[#FFE4E6] text-[#BE123C]'
        : telemetry.regime === 'Extreme Volatility'
          ? 'bg-[#FEF08A] text-[#854D0E]'
          : 'bg-[#DBEAFE] text-[#1D4ED8]';

  const rsiColor =
    telemetry.rsiZone === 'Overbought'
      ? 'text-[#DC2626]'
      : telemetry.rsiZone === 'Oversold'
        ? 'text-[#16A34A]'
        : 'text-[#1A1A1A]';

  const macdPositive = (telemetry.macd.histogram ?? 0) >= 0;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="neu-card bg-[#FFF8E7] p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#52525B]">
          <Activity className="h-3.5 w-3.5 text-[#3B82F6]" />
          <span>Regime</span>
        </div>
        <div className="mt-1.5">
          <span
            className={`inline-flex items-center gap-1 border-2 border-[#1A1A1A] px-2 py-0.5 text-[11px] font-bold ${regimeBadge}`}
          >
            {telemetry.regime === 'Trending Up' && <TrendingUp className="h-3 w-3" />}
            {telemetry.regime === 'Trending Down' && <TrendingDown className="h-3 w-3" />}
            {telemetry.regime}
          </span>
        </div>
      </div>

      <div className="neu-card p-3">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#52525B]">
          <span className="flex items-center gap-1">
            <Gauge className="h-3.5 w-3.5 text-[#3B82F6]" />
            RSI (14)
          </span>
          <span className="text-[10px]">{telemetry.rsiZone}</span>
        </div>
        <div className={`mt-1.5 text-base font-bold tabular-nums ${rsiColor}`}>
          {telemetry.rsi14 !== null ? telemetry.rsi14.toFixed(2) : '—'}
        </div>
      </div>

      <div className="neu-card p-3">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#52525B]">
          <span>MACD Hist</span>
          <span className="text-[10px]">EMA {telemetry.emaStack}</span>
        </div>
        <div
          className={`mt-1.5 text-base font-bold tabular-nums ${
            macdPositive ? 'text-[#16A34A]' : 'text-[#DC2626]'
          }`}
        >
          {telemetry.macd.histogram !== null
            ? `${macdPositive ? '+' : ''}${
                Math.abs(telemetry.macd.histogram) > 0 &&
                Math.abs(telemetry.macd.histogram) < 0.01
                  ? telemetry.macd.histogram.toPrecision(3)
                  : telemetry.macd.histogram.toFixed(4)
              }`
            : '—'}
        </div>
      </div>

      <div className="neu-card bg-[#FEF3C7] p-3">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#52525B]">
          <span className="flex items-center gap-1">
            <Waves className="h-3.5 w-3.5 text-[#EA580C]" />
            ATR %
          </span>
          <span className="text-[10px]">
            BB {telemetry.bollinger.bandwidthPercent?.toFixed(2) ?? '—'}%
          </span>
        </div>
        <div
          className={`mt-1.5 text-base font-bold tabular-nums ${
            (telemetry.atrPercent ?? 0) >= 3.5 ? 'text-[#EA580C]' : 'text-[#1A1A1A]'
          }`}
        >
          {telemetry.atrPercent !== null ? `${telemetry.atrPercent.toFixed(2)}%` : '—'}
        </div>
      </div>
    </div>
  );
}
