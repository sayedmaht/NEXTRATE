import { useEffect, useMemo, useState } from 'react';
import { adx, ema, macd, rsi } from 'indicatorts';
import {
  bearishengulfingpattern,
  bullishengulfingpattern,
  bullishhammerstick,
  doji,
  eveningstar,
  morningstar,
} from 'technicalindicators';
import type { Candle, Timeframe, UserProfile } from '@nextrate/shared';
import { Crown, Grid2x2, Loader2 } from 'lucide-react';
import { fetchKlines } from '../lib/apiClient';
import { canUseFeature } from '../lib/entitlements';

interface MtfConfluenceCardProps {
  symbol: string;
  profile: UserProfile | null;
  onUnlockPro: () => void;
}

interface TimeframeRow {
  tf: Timeframe;
  label: string;
  trend: 'Bullish' | 'Bearish' | 'Mixed';
  rsiVal: number | null;
  macdHist: number | null;
  adxVal: number | null;
  pattern: string;
}

const MTF_FRAMES: Array<{ tf: Timeframe; label: string }> = [
  { tf: '15m', label: '15M' },
  { tf: '1h', label: '1H' },
  { tf: '4h', label: '4H' },
  { tf: '1d', label: '1D' },
];

function detectPattern(candles: Candle[]): string {
  if (candles.length < 5) return 'None';
  const tail = candles.slice(-5);
  const input = {
    open: tail.map((c) => c.open),
    high: tail.map((c) => c.high),
    low: tail.map((c) => c.low),
    close: tail.map((c) => c.close),
  };

  if (bullishengulfingpattern(input)) return 'Bull Engulfing';
  if (bearishengulfingpattern(input)) return 'Bear Engulfing';
  if (morningstar(input)) return 'Morning Star';
  if (eveningstar(input)) return 'Evening Star';
  if (bullishhammerstick(input)) return 'Hammer';
  if (doji(input)) return 'Doji';
  return 'Neutral Bar';
}

function evaluateFrame(tf: Timeframe, label: string, rawCandles: Candle[]): TimeframeRow {
  const byTime = new Map<number, Candle>();
  for (const c of rawCandles) {
    if (Number.isFinite(c.time) && c.close > 0) byTime.set(c.time, c);
  }
  const candles = Array.from(byTime.values()).sort((a, b) => a.time - b.time);

  if (candles.length < 15) {
    return {
      tf,
      label,
      trend: 'Mixed',
      rsiVal: null,
      macdHist: null,
      adxVal: null,
      pattern: 'Warming up',
    };
  }

  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);

  const e20 = ema(closes, { period: Math.min(20, closes.length) });
  const e50 = ema(closes, { period: Math.min(50, closes.length) });
  const rsiArr = rsi(closes, { period: 14 });
  const macdRes = candles.length >= 26 ? macd(closes) : null;
  const adxRes = candles.length >= 20 ? adx(highs, lows, closes, { period: 14 }) : null;

  const lastClose = closes[closes.length - 1];
  const lastE20 = e20[e20.length - 1];
  const lastE50 = e50[e50.length - 1];
  const lastRsi = rsiArr[rsiArr.length - 1];
  const lastMacd = macdRes ? macdRes.macdLine[macdRes.macdLine.length - 1] : NaN;
  const lastSig = macdRes ? macdRes.signalLine[macdRes.signalLine.length - 1] : NaN;
  const lastAdx = adxRes ? adxRes.adx[adxRes.adx.length - 1] : NaN;

  const trend: 'Bullish' | 'Bearish' | 'Mixed' =
    lastClose > lastE20 && lastE20 > lastE50
      ? 'Bullish'
      : lastClose < lastE20 && lastE20 < lastE50
        ? 'Bearish'
        : 'Mixed';

  return {
    tf,
    label,
    trend,
    rsiVal: Number.isFinite(lastRsi) ? lastRsi : null,
    macdHist:
      Number.isFinite(lastMacd) && Number.isFinite(lastSig)
        ? lastMacd - lastSig
        : null,
    adxVal: Number.isFinite(lastAdx) ? lastAdx : null,
    pattern: detectPattern(candles),
  };
}

export function MtfConfluenceCard({
  symbol,
  profile,
  onUnlockPro,
}: MtfConfluenceCardProps) {
  const gate = canUseFeature(profile, 'mtf_matrix');
  const [rows, setRows] = useState<TimeframeRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all(
      MTF_FRAMES.map(async (f) => {
        try {
          const res = await fetchKlines(symbol, f.tf, 100);
          return evaluateFrame(f.tf, f.label, res.candles);
        } catch {
          return evaluateFrame(f.tf, f.label, []);
        }
      }),
    )
      .then((computed) => {
        if (!cancelled) setRows(computed);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const verdict = useMemo(() => {
    if (rows.length === 0) return 'LOADING';
    const bulls = rows.filter((r) => r.trend === 'Bullish').length;
    const bears = rows.filter((r) => r.trend === 'Bearish').length;
    if (bulls === 4) return '4/4 BULLISH ALIGNED';
    if (bears === 4) return '4/4 BEARISH ALIGNED';
    if (bulls >= 3) return `${bulls}/4 BULLISH BIAS`;
    if (bears >= 3) return `${bears}/4 BEARISH BIAS`;
    return 'MIXED / CHOPPY';
  }, [rows]);

  const verdictStyle = verdict.includes('BULLISH')
    ? 'bg-[#DCFCE7] text-[#15803D]'
    : verdict.includes('BEARISH')
      ? 'bg-[#FFE4E6] text-[#BE123C]'
      : 'bg-[#FDE047] text-[#111111]';

  return (
    <div className="neu-card relative overflow-hidden p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center border-2 border-[#111111] bg-[#BAE6FD]">
            <Grid2x2 className="h-4 w-4 text-[#111111]" />
          </span>
          <div>
            <h3 className="font-display text-sm font-bold uppercase text-[#111111]">
              MTF Confluence Matrix
            </h3>
            <p className="text-[11px] font-medium text-[#52525B]">
              15M • 1H • 4H • 1D math-engine alignment ($0 AI cost)
            </p>
          </div>
        </div>

        <span
          className={`border-2 border-[#111111] px-2.5 py-1 font-mono text-[11px] font-bold uppercase ${verdictStyle}`}
        >
          {loading ? 'COMPUTING…' : verdict}
        </span>
      </div>

      <div className={`mt-4 space-y-2 ${!gate.allowed ? 'select-none blur-sm' : ''}`}>
        {loading && rows.length === 0 ? (
          <div className="flex items-center gap-2 py-4 text-xs font-bold text-[#52525B]">
            <Loader2 className="h-4 w-4 animate-spin text-[#0095FF]" />
            <span>Evaluating 4 timeframes…</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] text-[10px] font-bold uppercase text-[#52525B]">
                  <th className="py-1.5 pr-2">TF</th>
                  <th className="py-1.5 pr-2">EMA 20/50</th>
                  <th className="py-1.5 pr-2">RSI(14)</th>
                  <th className="py-1.5 pr-2">MACD</th>
                  <th className="py-1.5 pr-2">ADX(14)</th>
                  <th className="py-1.5">Pattern</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] font-mono tabular-nums">
                {rows.map((r) => (
                  <tr key={r.tf}>
                    <td className="py-2 pr-2 font-bold text-[#111111]">
                      {r.label}
                    </td>
                    <td className="py-2 pr-2">
                      <span
                        className={`inline-block border border-[#111111] px-1.5 py-0.5 text-[10px] font-bold ${
                          r.trend === 'Bullish'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : r.trend === 'Bearish'
                              ? 'bg-[#FFE4E6] text-[#BE123C]'
                              : 'bg-[#F7F6F2] text-[#52525B]'
                        }`}
                      >
                        {r.trend}
                      </span>
                    </td>
                    <td className="py-2 pr-2 font-bold">
                      {r.rsiVal !== null ? r.rsiVal.toFixed(1) : '—'}
                    </td>
                    <td
                      className={`py-2 pr-2 font-bold ${
                        (r.macdHist ?? 0) >= 0
                          ? 'text-[#16A34A]'
                          : 'text-[#DC2626]'
                      }`}
                    >
                      {r.macdHist !== null
                        ? `${r.macdHist >= 0 ? '+' : ''}${
                            Math.abs(r.macdHist) > 0 && Math.abs(r.macdHist) < 0.001
                              ? r.macdHist.toPrecision(2)
                              : r.macdHist.toFixed(3)
                          }`
                        : '—'}
                    </td>
                    <td className="py-2 pr-2 font-bold">
                      {r.adxVal !== null ? r.adxVal.toFixed(1) : '—'}
                    </td>
                    <td className="py-2 font-sans text-[11px] font-bold text-[#111111]">
                      {r.pattern}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!gate.allowed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFDF7]/70 p-4 text-center">
          <button
            type="button"
            onClick={onUnlockPro}
            className="neu-btn inline-flex items-center gap-1.5 bg-[#FDE047] px-4 py-2 text-xs font-bold uppercase text-[#111111]"
          >
            <Crown className="h-3.5 w-3.5" />
            <span>[UNLOCK WITH PRO] — MTF Signal Grid</span>
          </button>
        </div>
      )}
    </div>
  );
}
