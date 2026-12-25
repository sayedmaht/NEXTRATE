import type { CrowdOdd } from '@nextrate/shared';
import { ExternalLink, Flame } from 'lucide-react';

interface CrowdOddsCardProps {
  asset: string;
  odds: CrowdOdd[];
  loading: boolean;
}

export function CrowdOddsCard({ asset, odds, loading }: CrowdOddsCardProps) {
  if (!loading && odds.length === 0) {
    // Cleanly collapse when Polymarket has no match or times out
    return null;
  }

  return (
    <div className="glass-card rounded-2xl p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-sky-400" />
          <h3 className="font-display text-sm font-semibold text-white">
            Crowd Probability Pulse
          </h3>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-400">
          Polymarket • {asset.replace(/USDT$/, '')}
        </span>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          <div className="h-12 animate-pulse rounded-xl bg-white/5" />
          <div className="h-12 animate-pulse rounded-xl bg-white/5" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {odds.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="block rounded-xl border border-white/[0.06] bg-white/[0.03] p-3 transition hover:border-sky-400/30 hover:bg-white/[0.05]"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium leading-snug text-slate-200">
                  {item.question}
                </p>
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              </div>

              <div className="mt-2.5 flex items-center gap-2 text-[11px] font-semibold tabular-nums">
                <span className="text-emerald-400">
                  YES {item.yesPercent.toFixed(1)}%
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-rose-500/25">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                    style={{ width: `${item.yesPercent}%` }}
                  />
                </div>
                <span className="text-rose-400">
                  NO {item.noPercent.toFixed(1)}%
                </span>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
