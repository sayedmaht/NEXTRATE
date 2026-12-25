import type { CrowdOdd, FiatRates, Ticker } from '@nextrate/shared';
import { ConverterCard } from '../components/ConverterCard';
import { CrowdOddsCard } from '../components/CrowdOddsCard';
import { convertUniversalAmount } from '../lib/fiatEngine';
import { Globe2 } from 'lucide-react';

interface ConvertPageProps {
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
  fiatRefreshing: boolean;
  onRefreshFiat: () => void;
  fromCode: string;
  toCode: string;
  onChangeFrom: (code: string) => void;
  onChangeTo: (code: string) => void;
  odds: CrowdOdd[];
  oddsLoading: boolean;
  onOpenCopilot: () => void;
}

const BENCHMARKS: Array<{ from: string; to: string; label: string }> = [
  { from: 'USD', to: 'INR', label: 'USD / INR' },
  { from: 'EUR', to: 'USD', label: 'EUR / USD' },
  { from: 'XAU', to: 'USD', label: 'Gold (XAU / USD)' },
  { from: 'BTC', to: 'INR', label: 'BTC / INR' },
  { from: 'ETH', to: 'USD', label: 'ETH / USD' },
  { from: 'SOL', to: 'INR', label: 'SOL / INR' },
];

export function ConvertPage({
  tickers,
  fiatRates,
  fiatRefreshing,
  onRefreshFiat,
  fromCode,
  toCode,
  onChangeFrom,
  onChangeTo,
  odds,
  oddsLoading,
  onOpenCopilot,
}: ConvertPageProps) {
  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <ConverterCard
          tickers={tickers}
          fiatRates={fiatRates}
          fiatRefreshing={fiatRefreshing}
          onRefreshFiat={onRefreshFiat}
          fromCode={fromCode}
          toCode={toCode}
          onChangeFrom={onChangeFrom}
          onChangeTo={onChangeTo}
          onOpenCopilot={onOpenCopilot}
        />
      </div>

      <div className="space-y-5 lg:col-span-5">
        <div className="glass-card rounded-3xl p-5">
          <div className="mb-3 flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-sm font-semibold text-white">
              Live Cross-Rate Matrix
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {BENCHMARKS.map((b) => {
              const { unitRate } = convertUniversalAmount({
                amount: 1,
                fromCode: b.from,
                toCode: b.to,
                tickers,
                fiatRates,
              });

              return (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => {
                    onChangeFrom(b.from);
                    onChangeTo(b.to);
                  }}
                  className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3 text-left transition hover:border-sky-400/35 hover:bg-white/[0.06]"
                >
                  <div className="text-[11px] font-medium text-slate-400">
                    {b.label}
                  </div>
                  <div className="mt-1 text-sm font-bold text-white tabular-nums">
                    {unitRate !== null
                      ? unitRate >= 100
                        ? unitRate.toLocaleString('en-US', {
                            maximumFractionDigits: 2,
                          })
                        : unitRate.toLocaleString('en-US', {
                            maximumFractionDigits: 4,
                          })
                      : '—'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <CrowdOddsCard asset={fromCode} odds={odds} loading={oddsLoading} />
      </div>
    </div>
  );
}
