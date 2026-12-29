import type { CrowdOdd } from '@nextrate/shared';
import { ExternalLink, Flame } from 'lucide-react';

interface CrowdOddsCardProps {
  asset: string;
  odds: CrowdOdd[];
  loading: boolean;
}

export function CrowdOddsCard({ asset, odds, loading }: CrowdOddsCardProps) {
  const visibleOdds = odds.slice(0, 3);

  return (
    <div className="neu-card flex min-h-[268px] flex-col justify-between p-4">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center border-2 border-[#1A1A1A] bg-[#FACC15]">
              <Flame className="h-4 w-4 text-[#1A1A1A]" />
            </span>
            <h3 className="font-display text-sm font-bold uppercase tracking-tight text-[#1A1A1A]">
              Crowd Odds Pulse
            </h3>
          </div>
          <span className="border-2 border-[#1A1A1A] bg-[#FFF8E7] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1A1A1A]">
            Polymarket • {asset.replace(/USDT$/, '')}
          </span>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            <div className="h-[62px] animate-pulse border-2 border-[#1A1A1A] bg-[#FFF8E7]" />
            <div className="h-[62px] animate-pulse border-2 border-[#1A1A1A] bg-[#FFF8E7]" />
            <div className="h-[62px] animate-pulse border-2 border-[#1A1A1A] bg-[#FFF8E7]" />
          </div>
        ) : visibleOdds.length === 0 ? (
          <div className="flex min-h-[196px] items-center justify-center border-2 border-dashed border-[#1A1A1A]/35 bg-[#FFF8E7] p-4 text-center text-xs font-bold text-[#3F3F46]">
            No active Polymarket odds matched {asset.replace(/USDT$/, '')} right now.
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleOdds.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="neu-card-hover block p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="line-clamp-2 text-xs font-bold leading-snug text-[#1A1A1A]">
                    {item.question}
                  </p>
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1A1A1A]" />
                </div>

                <div className="mt-2.5 flex items-center gap-2 text-[11px] font-bold tabular-nums">
                  <span className="text-[#047857]">
                    YES {item.yesPercent.toFixed(1)}%
                  </span>
                  <div className="h-2.5 flex-1 overflow-hidden border-2 border-[#1A1A1A] bg-[#FFE4E6]">
                    <div
                      className="h-full bg-[#84CC16] transition-all duration-500"
                      style={{ width: `${item.yesPercent}%` }}
                    />
                  </div>
                  <span className="text-[#B91C1C]">
                    NO {item.noPercent.toFixed(1)}%
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
