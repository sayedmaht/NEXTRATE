import type { ConnectionTelemetry } from '../lib/wsManager';

interface ConnectionBadgeProps {
  telemetry: ConnectionTelemetry;
}

export function ConnectionBadge({ telemetry }: ConnectionBadgeProps) {
  const isLive = telemetry.state === 'live';
  const isFailover = telemetry.state === 'failover';

  const bgClass = isLive
    ? 'bg-[#DCFCE7] text-[#15803D]'
    : isFailover
      ? 'bg-[#FEF08A] text-[#854D0E]'
      : 'bg-[#FFE4E6] text-[#BE123C]';

  const dotClass = isLive
    ? 'bg-[#16A34A]'
    : isFailover
      ? 'bg-[#CA8A04]'
      : 'bg-[#DC2626]';

  const label = isLive
    ? `LIVE • ${telemetry.latencyMs ?? 28}ms`
    : isFailover
      ? `FAILOVER (${telemetry.provider.toUpperCase()})`
      : 'RECONNECTING';

  return (
    <div
      className={`inline-flex items-center gap-2 border-2 border-[#1A1A1A] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide shadow-[2px_2px_0_#1A1A1A] tabular-nums ${bgClass}`}
      title={`Stream provider: ${telemetry.provider}`}
    >
      <span className={`inline-block h-2.5 w-2.5 border border-[#1A1A1A] ${dotClass}`} />
      <span>{label}</span>
    </div>
  );
}
