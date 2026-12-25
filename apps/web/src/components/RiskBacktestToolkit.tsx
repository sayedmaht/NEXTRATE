import { useEffect, useMemo, useState } from 'react';
import { backtest, sma, type Asset } from 'indicatorts';
import type { Candle, ChartLevels, FiatRates, UserProfile } from '@nextrate/shared';
import { Calculator, Crown, History, Sparkles } from 'lucide-react';
import { fetchKlines } from '../lib/apiClient';
import { canUseFeature } from '../lib/entitlements';

interface RiskBacktestToolkitProps {
  symbol: string;
  spotPrice: number;
  aiLevels: ChartLevels | null;
  fiatRates: FiatRates | null;
  profile: UserProfile | null;
  onUnlockPro: () => void;
}

export function RiskBacktestToolkit({
  symbol,
  spotPrice,
  aiLevels,
  fiatRates,
  profile,
  onUnlockPro,
}: RiskBacktestToolkitProps) {
  const gate = canUseFeature(profile, 'risk_backtester');
  const [tab, setTab] = useState<'sizer' | 'dca'>('sizer');

  // Position Sizer state
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');
  const [accountBalance, setAccountBalance] = useState('10000');
  const [riskPercent, setRiskPercent] = useState('1');
  const [entryPrice, setEntryPrice] = useState(
    spotPrice > 0 ? String(spotPrice) : '100',
  );
  const [stopLoss, setStopLoss] = useState(
    spotPrice > 0 ? (spotPrice * 0.96).toFixed(4) : '96',
  );
  const [targetPrice, setTargetPrice] = useState(
    spotPrice > 0 ? (spotPrice * 1.08).toFixed(4) : '108',
  );

  // 90-Day DCA & Strategy Backtester state
  const [weeklyAmountUsd, setWeeklyAmountUsd] = useState('100');
  const [dailyCandles, setDailyCandles] = useState<Candle[]>([]);

  useEffect(() => {
    if (spotPrice > 0) {
      setEntryPrice(String(Number(spotPrice.toPrecision(6))));
      if (!aiLevels) {
        setStopLoss(String(Number((spotPrice * 0.96).toPrecision(6))));
        setTargetPrice(String(Number((spotPrice * 1.08).toPrecision(6))));
      }
    }
  }, [symbol, spotPrice, aiLevels]);

  useEffect(() => {
    let cancelled = false;
    void fetchKlines(symbol, '1d', 90)
      .then((res) => {
        if (!cancelled) setDailyCandles(res.candles);
      })
      .catch(() => {
        if (!cancelled) setDailyCandles([]);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const handleLoadFromAi = () => {
    if (!aiLevels) return;
    setEntryPrice(String(Number(spotPrice.toPrecision(6))));
    setStopLoss(String(aiLevels.invalidation));
    setTargetPrice(String(aiLevels.target));
  };

  const inrPerUsd = fiatRates?.rates['inr'] ?? 85;
  const fxFactor = currency === 'INR' ? inrPerUsd : 1;

  const sizer = useMemo(() => {
    const balLocal = Number(accountBalance) || 0;
    const balUsd = balLocal / fxFactor;
    const rPct = Math.max(0.1, Math.min(100, Number(riskPercent) || 1));
    const entry = Number(entryPrice) || 0;
    const stop = Number(stopLoss) || 0;
    const target = Number(targetPrice) || 0;

    const riskPerUnit = Math.abs(entry - stop);
    const rewardPerUnit = Math.abs(target - entry);
    const maxLossUsd = balUsd * (rPct / 100);
    const units = riskPerUnit > 0 ? maxLossUsd / riskPerUnit : 0;
    const positionUsd = units * entry;
    const rrRatio = riskPerUnit > 0 ? rewardPerUnit / riskPerUnit : 0;

    return {
      units,
      positionUsd,
      positionLocal: positionUsd * fxFactor,
      maxLossLocal: maxLossUsd * fxFactor,
      rrRatio,
      lowRrWarning: rrRatio > 0 && rrRatio < 1.5,
    };
  }, [accountBalance, riskPercent, entryPrice, stopLoss, targetPrice, fxFactor]);

  const dcaResult = useMemo(() => {
    const weekly = Math.max(1, Number(weeklyAmountUsd) || 100);
    if (dailyCandles.length < 14) return null;

    let invested = 0;
    let totalUnits = 0;
    const equityCurve: number[] = [];
    let peakEquity = 0;
    let maxDrawdownPct = 0;

    for (let i = 0; i < dailyCandles.length; i++) {
      const close = dailyCandles[i].close;
      if (i % 7 === 0) {
        invested += weekly;
        totalUnits += weekly / close;
      }
      const value = totalUnits * close;
      equityCurve.push(value);
      if (value > peakEquity) peakEquity = value;
      if (peakEquity > 0) {
        const dd = ((peakEquity - value) / peakEquity) * 100;
        if (dd > maxDrawdownPct) maxDrawdownPct = dd;
      }
    }

    const finalValue = equityCurve[equityCurve.length - 1] ?? 0;
    const roiPct = invested > 0 ? ((finalValue - invested) / invested) * 100 : 0;

    // Also evaluate 20-SMA trend strategy via indicatorts backtest helper
    let smaStrategyGainPct = 0;
    try {
      const closes = dailyCandles.map((c) => c.close);
      const ma20 = sma(closes, { period: 20 });
      const asset: Asset = {
        dates: dailyCandles.map((c) => new Date(c.time * 1000)),
        openings: dailyCandles.map((c) => c.open),
        closings: closes,
        highs: dailyCandles.map((c) => c.high),
        lows: dailyCandles.map((c) => c.low),
        volumes: dailyCandles.map((c) => c.volume),
      };
      const results = backtest(asset, [
        {
          name: '20-SMA Trend',
          strategy: (a) =>
            a.closings.map((c, idx) => (c > (ma20[idx] ?? c) ? 1 : -1)),
        },
      ]);
      smaStrategyGainPct = (results[0]?.gain ?? 0) * 100;
    } catch {
      smaStrategyGainPct = 0;
    }

    return {
      invested,
      finalValue,
      roiPct,
      maxDrawdownPct,
      equityCurve,
      smaStrategyGainPct,
    };
  }, [dailyCandles, weeklyAmountUsd]);

  return (
    <div className="neu-card relative overflow-hidden p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center border-2 border-[#111111] bg-[#FDE047]">
            {tab === 'sizer' ? (
              <Calculator className="h-4 w-4 text-[#111111]" />
            ) : (
              <History className="h-4 w-4 text-[#111111]" />
            )}
          </span>
          <h3 className="font-display text-sm font-bold uppercase text-[#111111]">
            Risk & 90D Backtest Toolkit
          </h3>
        </div>

        <div className="flex border-2 border-[#111111] bg-[#F7F6F2] p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setTab('sizer')}
            className={`px-2.5 py-1 ${
              tab === 'sizer' ? 'bg-[#0095FF] text-white' : 'text-[#111111]'
            }`}
          >
            Position Sizer
          </button>
          <button
            type="button"
            onClick={() => setTab('dca')}
            className={`px-2.5 py-1 ${
              tab === 'dca' ? 'bg-[#0095FF] text-white' : 'text-[#111111]'
            }`}
          >
            90D DCA Backtest
          </button>
        </div>
      </div>

      <div className={!gate.allowed ? 'select-none blur-sm' : ''}>
        {tab === 'sizer' ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <span>Account Currency:</span>
                {(['USD', 'INR'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCurrency(c)}
                    className={`border-2 border-[#111111] px-2 py-0.5 text-[11px] font-bold ${
                      currency === c
                        ? 'bg-[#FDE047] text-[#111111]'
                        : 'bg-[#FFFFFF] text-[#52525B]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              {aiLevels && (
                <button
                  type="button"
                  onClick={handleLoadFromAi}
                  className="neu-btn inline-flex items-center gap-1 bg-[#BAE6FD] px-2.5 py-1 text-[11px] font-bold uppercase text-[#111111]"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Load from AI Levels</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#52525B]">
                  Balance ({currency})
                </label>
                <input
                  type="number"
                  value={accountBalance}
                  onChange={(e) => setAccountBalance(e.target.value)}
                  className="neu-input w-full px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#52525B]">
                  Risk %
                </label>
                <input
                  type="number"
                  step="0.25"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(e.target.value)}
                  className="neu-input w-full px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#52525B]">
                  Entry (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(e.target.value)}
                  className="neu-input w-full px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#52525B]">
                  Stop-Loss (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  value={stopLoss}
                  onChange={(e) => setStopLoss(e.target.value)}
                  className="neu-input w-full px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#52525B]">
                  Target (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  className="neu-input w-full px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 border-2 border-[#111111] bg-[#F7F6F2] p-3 font-mono tabular-nums">
              <div>
                <div className="text-[10px] font-bold text-[#52525B]">
                  POSITION SIZE
                </div>
                <div className="text-sm font-extrabold text-[#111111]">
                  {sizer.units.toFixed(4)}
                </div>
                <div className="text-[10px] text-[#52525B]">
                  {currency === 'INR' ? '₹' : '$'}
                  {sizer.positionLocal.toLocaleString('en-US', {
                    maximumFractionDigits: 0,
                  })}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-[#52525B]">
                  RISK : REWARD
                </div>
                <div
                  className={`text-sm font-extrabold ${
                    sizer.lowRrWarning ? 'text-[#DC2626]' : 'text-[#16A34A]'
                  }`}
                >
                  1:{sizer.rrRatio.toFixed(2)} R:R
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-[#52525B]">
                  MAX LOSS
                </div>
                <div className="text-sm font-extrabold text-[#DC2626]">
                  -{currency === 'INR' ? '₹' : '$'}
                  {sizer.maxLossLocal.toLocaleString('en-US', {
                    maximumFractionDigits: 2,
                  })}
                </div>
              </div>
            </div>

            {sizer.lowRrWarning && (
              <p className="border-2 border-[#111111] bg-[#FFE4E6] px-3 py-1.5 text-[11px] font-bold text-[#BE123C]">
                Warning: Risk-to-Reward is below 1:1.5. Consider tightening your
                stop or waiting for a better entry.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold uppercase text-[#111111]">
                Weekly DCA (USD):
              </label>
              <input
                type="number"
                min="1"
                value={weeklyAmountUsd}
                onChange={(e) => setWeeklyAmountUsd(e.target.value)}
                className="neu-input w-28 px-2.5 py-1.5 text-xs font-bold tabular-nums"
              />
            </div>

            {dcaResult ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 border-2 border-[#111111] bg-[#F7F6F2] p-3 font-mono tabular-nums sm:grid-cols-4">
                  <div>
                    <div className="text-[10px] text-[#52525B]">INVESTED</div>
                    <div className="text-sm font-extrabold text-[#111111]">
                      ${dcaResult.invested.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#52525B]">VALUE NOW</div>
                    <div className="text-sm font-extrabold text-[#111111]">
                      ${dcaResult.finalValue.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#52525B]">DCA ROI</div>
                    <div
                      className={`text-sm font-extrabold ${
                        dcaResult.roiPct >= 0
                          ? 'text-[#16A34A]'
                          : 'text-[#DC2626]'
                      }`}
                    >
                      {dcaResult.roiPct >= 0 ? '+' : ''}
                      {dcaResult.roiPct.toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#52525B]">MAX DD</div>
                    <div className="text-sm font-extrabold text-[#DC2626]">
                      -{dcaResult.maxDrawdownPct.toFixed(1)}%
                    </div>
                  </div>
                </div>

                {/* Equity mini-chart */}
                <div className="border-2 border-[#111111] bg-[#FFFFFF] p-2.5">
                  <div className="mb-1 flex justify-between text-[10px] font-bold uppercase text-[#52525B]">
                    <span>90-Day DCA Equity Curve</span>
                    <span>
                      20-SMA Strategy: {dcaResult.smaStrategyGainPct >= 0 ? '+' : ''}
                      {dcaResult.smaStrategyGainPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex h-12 items-end gap-0.5">
                    {dcaResult.equityCurve
                      .filter((_, i) => i % 3 === 0)
                      .map((val, idx, arr) => {
                        const max = Math.max(...arr, 1);
                        const hPct = Math.max(8, Math.round((val / max) * 100));
                        return (
                          <div
                            key={idx}
                            style={{ height: `${hPct}%` }}
                            className="flex-1 bg-[#0095FF]"
                          />
                        );
                      })}
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs font-medium text-[#52525B]">
                Loading 90-day daily candles…
              </p>
            )}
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
            <span>[UNLOCK WITH PRO] — Risk & 90D Backtester</span>
          </button>
        </div>
      )}
    </div>
  );
}
