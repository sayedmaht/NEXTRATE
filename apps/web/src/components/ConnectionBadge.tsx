import type { ConnectionTelemetry } from '../lib/wsManager';

interface ConnectionBadgeProps {
  telemetry: ConnectionTelemetry;
}

export function ConnectionBadge({ telemetry }: ConnectionBadgeProps) {
  const isLive = telemetry.state === 'live';
  const isFailover = telemetry.state === 'failover';

  const bgClass = isLive
    ? 'bg-[#DCFCE7] text-[#14532D]'
    : isFailover
      ? 'bg-[#FEF08A] text-[#713F12]'
      : 'bg-[#FFE4E6] text-[#991B1B]';

  const dotClass = isLive
    ? 'bg-[#15803D]'
    : isFailover
      ? 'bg-[#CA8A04]'
      : 'bg-[#B91C1C]';

  const label = isLive
    ? 'LIVE'
    : isFailover
      ? 'FAILOVER'
      : 'SYNCING';

  return (
    <div
      className={`inline-flex min-w-[98px] items-center justify-center gap-2 border-2 border-[#1A1A1A] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide shadow-[2px_2px_0_#1A1A1A] ${bgClass}`}
    >
      <span className={`inline-block h-2.5 w-2.5 shrink-0 border border-[#1A1A1A] ${dotClass}`} />
      <span>{label}</span>
    </div>
  );
}
