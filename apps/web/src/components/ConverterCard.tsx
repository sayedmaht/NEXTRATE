import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';
import type { FiatRates, Ticker } from '@nextrate/shared';
import {
  ArrowUpDown,
  Copy,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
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

const AmountSchema = z
  .string()
  .trim()
  .refine((val) => {
    if (val === '') return false;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 && n <= 1_000_000_000;
  }, 'Enter a valid non-negative amount');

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
  const [amountError, setAmountError] = useState<string | null>(null);
  const [flashDir, setFlashDir] = useState<'up' | 'down' | null>(null);
  const prevOutputRef = useRef<number | null>(null);

  const assets = useMemo(() => getAllConvertibleAssets(), []);
  const amountValid = AmountSchema.safeParse(amountInput);
  const numericAmount = amountValid.success ? Number(amountInput) : 0;

  const { output, unitRate } = useMemo(
    () =>
      convertUniversalAmount({
        amount: numericAmount,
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

  const handleAmountChange = (val: string) => {
    setAmountInput(val);
    const res = AmountSchema.safeParse(val);
    setAmountError(res.success ? null : res.error.issues[0]?.message ?? null);
  };

  const handleSwap = () => {
    const prevFrom = fromCode;
    onChangeFrom(toCode);
    onChangeTo(prevFrom);
  };

  const handleCopyRate = async () => {
    if (output === null) return;
    const text = `${amountInput} ${fromCode} = ${formatConvertedValue(output)} ${toCode}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Copied: ${text}`);
    } catch {
      toast.error('Clipboard unavailable');
    }
  };

  const handleResetPair = () => {
    const prev = { fromCode, toCode, amountInput };
    onChangeFrom('BTC');
    onChangeTo('INR');
    setAmountInput('1');
    setAmountError(null);

    toast('Converter reset to BTC → INR', {
      duration: 5000,
      action: {
        label: 'Undo',
        onClick: () => {
          onChangeFrom(prev.fromCode);
          onChangeTo(prev.toCode);
          setAmountInput(prev.amountInput);
        },
      },
    });
  };

  return (
    <div className="neu-card-lg p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-block border-2 border-[#1A1A1A] bg-[#FACC15] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1A1A1A]">
            Live Spot Engine
          </span>
          <h2 className="font-display mt-1.5 text-xl font-bold uppercase tracking-tight text-[#1A1A1A]">
            💱 Currency Converter
          </h2>
          <p className="text-xs font-medium text-[#52525B]">
            Crypto ↔ 200+ Fiat Currencies ↔ Gold, Silver & Platinum
          </p>
        </div>

        <div className="flex items-center gap-2">
          {fiatRates && (
            <span className="border-2 border-[#1A1A1A] bg-[#FFF8E7] px-2.5 py-1 text-[10px] font-bold uppercase text-[#1A1A1A]">
              FX: {fiatRates.source} • {fiatRates.date}
            </span>
          )}
          <button
            type="button"
            onClick={handleResetPair}
            title="Reset converter pair"
            className="neu-btn bg-[#FFFFFF] p-2 text-[#1A1A1A]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRefreshFiat}
            disabled={fiatRefreshing}
            title="Refresh FX rates"
            className="neu-btn bg-[#FFFFFF] p-2 text-[#1A1A1A] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${fiatRefreshing ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* From box */}
      <div className="mt-5 border-2 border-[#1A1A1A] bg-[#FFF8E7] p-3.5 shadow-[3px_3px_0_#1A1A1A]">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[#52525B]">
          <span>From</span>
          <span>Live Spot Cross</span>
        </div>
        <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <select
            value={fromCode}
            onChange={(e) => onChangeFrom(e.target.value)}
            aria-label="From Currency"
            className="neu-input px-3 py-2 text-sm font-bold"
          >
            <optgroup label="🪙 Crypto">
              {assets
                .filter((a) => a.kind === 'crypto')
                .map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
            </optgroup>
            <optgroup label="💵 Fiat & Metals">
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
            onChange={(e) => handleAmountChange(e.target.value)}
            aria-label="Amount"
            className={`neu-input w-full px-3 py-2 text-right text-2xl font-bold tabular-nums ${
              amountError ? 'border-[#DC2626]' : ''
            }`}
          />
        </div>
        {amountError && (
          <p className="mt-1.5 text-right text-[11px] font-bold text-[#DC2626]">
            {amountError}
          </p>
        )}
      </div>

      {/* Swap + Quick Chips */}
      <div className="my-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_AMOUNTS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleAmountChange(String(chip))}
              className={`neu-btn px-3 py-1 text-xs font-bold tabular-nums ${
                amountInput === String(chip)
                  ? 'bg-[#3B82F6] text-white'
                  : 'bg-[#FFFFFF] text-[#1A1A1A]'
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
          className="neu-btn inline-flex items-center gap-1.5 bg-[#FACC15] px-3.5 py-1.5 text-xs font-bold uppercase text-[#1A1A1A]"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          <span>Swap</span>
        </button>
      </div>

      {/* To box */}
      <div className="border-2 border-[#1A1A1A] bg-[#FEF3C7] p-3.5 shadow-[3px_3px_0_#1A1A1A]">
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase text-[#52525B]">
          <span>To (Live Output)</span>
          <div className="flex items-center gap-2">
            {unitRate !== null && (
              <span className="tabular-nums text-[#1A1A1A]">
                1 {fromCode} = {formatConvertedValue(unitRate)} {toCode}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleCopyRate()}
              disabled={output === null}
              title="Copy converted value"
              className="inline-flex items-center gap-1 border border-[#1A1A1A] bg-[#FFFFFF] px-1.5 py-0.5 text-[10px] font-bold text-[#1A1A1A] hover:bg-[#FACC15] disabled:opacity-40"
            >
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </button>
          </div>
        </div>
        <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <select
            value={toCode}
            onChange={(e) => onChangeTo(e.target.value)}
            aria-label="To Currency"
            className="neu-input px-3 py-2 text-sm font-bold"
          >
            <optgroup label="💵 Fiat & Metals">
              {assets
                .filter((a) => a.kind !== 'crypto')
                .map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
            </optgroup>
            <optgroup label="🪙 Crypto">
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
            className={`border-2 border-[#1A1A1A] bg-[#FFFFFF] px-3 py-2 text-right text-2xl font-bold tabular-nums sm:min-w-[210px] sm:text-3xl ${
              flashDir === 'up'
                ? 'animate-tick-up text-[#16A34A]'
                : flashDir === 'down'
                  ? 'animate-tick-down text-[#DC2626]'
                  : 'text-[#1A1A1A]'
            }`}
          >
            {formatConvertedValue(output)}
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          onClick={onRefreshFiat}
          className="neu-btn flex flex-1 items-center justify-center gap-2 bg-[#3B82F6] py-2.5 text-xs font-bold uppercase text-white"
        >
          <Zap className="h-4 w-4" />
          <span>Sync Latest Spot</span>
        </button>

        {onOpenCopilot && (
          <button
            type="button"
            onClick={onOpenCopilot}
            className="neu-btn flex flex-1 items-center justify-center gap-2 bg-[#84CC16] py-2.5 text-xs font-bold uppercase text-[#1A1A1A]"
          >
            <Sparkles className="h-4 w-4" />
            <span>Ask AI: {fromCode} → {toCode}?</span>
          </button>
        )}
      </div>
    </div>
  );
}
