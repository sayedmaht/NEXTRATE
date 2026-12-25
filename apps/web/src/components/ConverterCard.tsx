import { useEffect, useMemo, useRef, useState } from 'react';
import type { FiatRates, Ticker } from '@nextrate/shared';
import { ArrowUpDown, RefreshCw, Sparkles } from 'lucide-react';
import {
  convertUniversalAmount,
  getAllConvertibleAssets,
} from '../lib/fiatEngine';

interface ConverterCardProps {
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
  fiatRefreshing: boolean;
  onRefreshFiat: () => void;
  fromCode: string;
  toCode: string;
  onChangeFrom: (code: string) => void;
  onChangeTo: (code: string) => void;
  onOpenCopilot?: () => void;
}

const QUICK_AMOUNTS = [1, 10, 100, 1000];

function formatConvertedValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (value === 0) return '0.00';
  if (value >= 1000) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (value >= 1) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 6,
  });
}

export function ConverterCard({
  tickers,
  fiatRates,
  fiatRefreshing,
  onRefreshFiat,
  fromCode,
  toCode,
  onChangeFrom,
  onChangeTo,
  onOpenCopilot,
}: ConverterCardProps) {
  const [amountInput, setAmountInput] = useState('1');
  const [flashDir, setFlashDir] = useState<'up' | 'down' | null>(null);
  const prevOutputRef = useRef<number | null>(null);

  const assets = useMemo(() => getAllConvertibleAssets(), []);
  const numericAmount = Number(amountInput);

  const { output, unitRate } = useMemo(
    () =>
      convertUniversalAmount({
        amount: Number.isFinite(numericAmount) ? numericAmount : 0,
        fromCode,
        toCode,
        tickers,
        fiatRates,
      }),
    [numericAmount, fromCode, toCode, tickers, fiatRates],
  );

  useEffect(() => {
    if (output === null || prevOutputRef.current === null) {
      prevOutputRef.current = output;
      return;
    }
    if (output > prevOutputRef.current) {
      setFlashDir('up');
    } else if (output < prevOutputRef.current) {
      setFlashDir('down');
    }
    prevOutputRef.current = output;

    const timer = setTimeout(() => setFlashDir(null), 550);
    return () => clearTimeout(timer);
  }, [output]);

  const handleSwap = () => {
    const prevFrom = fromCode;
    onChangeFrom(toCode);
    onChangeTo(prevFrom);
  };

  return (
    <div className="glass-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-sky-400">
            Universal Live Converter
          </span>
          <h2 className="font-display text-lg font-bold text-white">
            Crypto ↔ Fiat ↔ Metals
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {fiatRates && (
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium text-slate-400">
              FX: {fiatRates.source} • {fiatRates.date}
            </span>
          )}
          <button
            type="button"
            onClick={onRefreshFiat}
            disabled={fiatRefreshing}
            title="Refresh FX rates"
            className="rounded-full border border-white/10 bg-white/5 p-1.5 text-slate-300 transition hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${fiatRefreshing ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* From box */}
      <div className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-3.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>You Send</span>
          <span>Live Spot Cross</span>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <select
            value={fromCode}
            onChange={(e) => onChangeFrom(e.target.value)}
            aria-label="From Currency"
            className="rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-sm font-semibold text-white focus:border-sky-400 focus:outline-none"
          >
            <optgroup label="Crypto">
              {assets
                .filter((a) => a.kind === 'crypto')
                .map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Fiat & Metals">
              {assets
                .filter((a) => a.kind !== 'crypto')
                .map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
            </optgroup>
          </select>

          <input
            type="number"
            min="0"
            step="any"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            aria-label="Amount"
            className="w-full bg-transparent text-right text-2xl font-bold text-white tabular-nums focus:outline-none"
          />
        </div>
      </div>

      {/* Swap + Quick Chips */}
      <div className="my-3 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_AMOUNTS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setAmountInput(String(chip))}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                amountInput === String(chip)
                  ? 'border-sky-400/40 bg-sky-500/20 text-sky-300'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {chip}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleSwap}
          aria-label="Swap currencies"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-sky-400/40 hover:bg-sky-500/20"
        >
          <ArrowUpDown className="h-3.5 w-3.5 text-sky-400" />
          <span>Swap</span>
        </button>
      </div>

      {/* To box */}
      <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>You Receive (Live)</span>
          {unitRate !== null && (
            <span className="tabular-nums text-slate-300">
              1 {fromCode} = {formatConvertedValue(unitRate)} {toCode}
            </span>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-3">
          <select
            value={toCode}
            onChange={(e) => onChangeTo(e.target.value)}
            aria-label="To Currency"
            className="rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-sm font-semibold text-white focus:border-sky-400 focus:outline-none"
          >
            <optgroup label="Fiat & Metals">
              {assets
                .filter((a) => a.kind !== 'crypto')
                .map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Crypto">
              {assets
                .filter((a) => a.kind === 'crypto')
                .map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
            </optgroup>
          </select>

          <div
            className={`text-right text-2xl font-bold tabular-nums transition-colors sm:text-3xl ${
              flashDir === 'up'
                ? 'animate-tick-up text-emerald-400'
                : flashDir === 'down'
                  ? 'animate-tick-down text-rose-400'
                  : 'text-white'
            }`}
          >
            {formatConvertedValue(output)}
          </div>
        </div>
      </div>

      {onOpenCopilot && (
        <button
          type="button"
          onClick={onOpenCopilot}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-sky-400/25 bg-sky-500/10 py-2.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Ask AI Copilot: Convert {fromCode} → {toCode} now or wait?</span>
        </button>
      )}
    </div>
  );
}
