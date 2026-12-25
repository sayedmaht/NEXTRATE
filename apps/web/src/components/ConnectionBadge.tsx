import type { ConnectionTelemetry } from '../lib/wsManager';

interface ConnectionBadgeProps {
  telemetry: ConnectionTelemetry;
}

export function ConnectionBadge({ telemetry }: ConnectionBadgeProps) {
  const isLive = telemetry.state === 'live';
  const isFailover = telemetry.state === 'failover';

  const dotClass = isLive
    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]'
    : isFailover
      ? 'bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.9)]'
      : 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.9)]';

  const pillClass = isLive
    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
    : isFailover
      ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
      : 'border-rose-500/25 bg-rose-500/10 text-rose-300';

  const label = isLive
    ? `LIVE • ${telemetry.latencyMs ?? 28}ms`
    : isFailover
      ? `FAILOVER (${telemetry.provider.toUpperCase()})`
      : 'RECONNECTING';

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide tabular-nums ${pillClass}`}
      title={`Stream provider: ${telemetry.provider}`}
    >
      <span className="relative flex h-2 w-2">
        <span
          className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${dotClass}`}
        />
        <span className={`relative inline-flex h-2 w-2 rounded-full ${dotClass}`} />
      </span>
      <span>{label}</span>
    </div>
  );
}
