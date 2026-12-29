import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type {
  AssetCatalogItem,
  FiatRates,
  Ticker,
  UserProfile,
} from '@nextrate/shared';
import {
  ArrowUpDown,
  Copy,
  Crown,
  Layers,
  Percent,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { canUseFeature } from '../lib/entitlements';
import { convertUniversalAmount } from '../lib/fiatEngine';
import { notify } from '../lib/notify';
import { NeoBrutalAssetPicker } from './NeoBrutalAssetPicker';

interface ConverterCardProps {
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
  assetCatalog: AssetCatalogItem[];
  fiatRefreshing: boolean;
  onRefreshFiat: () => void;
  fromCode: string;
  toCode: string;
  onChangeFrom: (code: string) => void;
  onChangeTo: (code: string) => void;
  profile: UserProfile | null;
  onUnlockPro: () => void;
  onOpenCopilot?: () => void;
}

const QUICK_AMOUNTS = [1, 10, 100, 1000];
const DEFAULT_BATCH_TARGETS = ['INR', 'EUR', 'GBP', 'AED', 'BTC', 'XAU'];
const FEE_PRESETS = [
  { label: '0% Spot', pct: 0 },
  { label: '0.5% Wise', pct: 0.5 },
  { label: '3.5% Bank', pct: 3.5 },
  { label: '4.5% Card', pct: 4.5 },
];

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
  assetCatalog,
  fiatRefreshing,
  onRefreshFiat,
  fromCode,
  toCode,
  onChangeFrom,
  onChangeTo,
  profile,
  onUnlockPro,
  onOpenCopilot,
}: ConverterCardProps) {
  const proGate = canUseFeature(profile, 'batch_converter');

  const [amountInput, setAmountInput] = useState('1');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [flashDir, setFlashDir] = useState<'up' | 'down' | null>(null);
  const prevOutputRef = useRef<number | null>(null);

  // Pro Batch & Hidden Fee Simulator state
  const [proTab, setProTab] = useState<'batch' | 'fees'>('batch');
  const [batchTargets, setBatchTargets] = useState<string[]>(
    DEFAULT_BATCH_TARGETS,
  );
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [feePctInput, setFeePctInput] = useState('3.5');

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

  const batchResults = useMemo(() => {
    return batchTargets.map((code) => {
      const res = convertUniversalAmount({
        amount: numericAmount,
        fromCode,
        toCode: code,
        tickers,
        fiatRates,
      });
      return { code, output: res.output };
    });
  }, [batchTargets, numericAmount, fromCode, tickers, fiatRates]);

  const feeComparison = useMemo(() => {
    const pct = Math.max(0, Math.min(25, Number(feePctInput) || 0));
    const grossTarget = output ?? 0;
    const lostTarget = grossTarget * (pct / 100);
    const netTarget = grossTarget - lostTarget;
    const lostSource = numericAmount * (pct / 100);
    return { pct, grossTarget, lostTarget, netTarget, lostSource };
  }, [feePctInput, output, numericAmount]);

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
      notify.success(`Copied: ${text}`);
    } catch {
      notify.error('Clipboard unavailable');
    }
  };

  const handleCopyAllBatch = async () => {
    const lines = batchResults.map(
      (r) =>
        `${amountInput} ${fromCode} = ${formatConvertedValue(r.output)} ${r.code}`,
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      notify.success('Copied all 6 live batch conversions');
    } catch {
      notify.error('Clipboard unavailable');
    }
  };

  const handleResetPair = () => {
    const prev = { fromCode, toCode, amountInput };
    onChangeFrom('BTC');
    onChangeTo('INR');
    setAmountInput('1');
    setAmountError(null);

    notify('Converter reset to BTC → INR', {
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
    <div className="space-y-5">
      <div className="neu-card-lg p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-block border-2 border-[#111111] bg-[#FDE047] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#111111]">
              {assetCatalog.length}+ Live Assets
            </span>
            <h2 className="font-display mt-1.5 text-xl font-bold uppercase tracking-tight text-[#111111]">
              💱 Currency Converter
            </h2>
            <p className="text-xs font-medium text-[#52525B]">
              350+ Live Crypto Coins ↔ 165 World Fiat ↔ Precious Metals
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="min-w-[144px] border border-[#111111] bg-[#F7F6F2] px-2.5 py-1 text-center text-[10px] font-bold uppercase text-[#111111] tabular-nums">
              {fiatRates
                ? `FX: ${fiatRates.source} • ${fiatRates.date}`
                : 'FX: Syncing…'}
            </span>
            <button
              type="button"
              onClick={handleResetPair}
              title="Reset converter pair"
              aria-label="Reset converter pair"
              className="neu-btn bg-[#FFFFFF] p-2 text-[#111111]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onRefreshFiat}
              disabled={fiatRefreshing}
              title="Refresh FX rates"
              aria-label="Refresh FX rates"
              className="neu-btn bg-[#FFFFFF] p-2 text-[#111111] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${fiatRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* From box */}
        <div className="mt-5 min-h-[104px] border-2 border-[#111111] bg-[#F7F6F2] p-3.5 shadow-[3px_3px_0_#111111]">
          <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-1.5 text-[11px] font-bold uppercase text-[#3F3F46]">
            <span>From</span>
            <span>Live Spot Cross</span>
          </div>
          <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <NeoBrutalAssetPicker
              label="From Currency"
              selectedCode={fromCode}
              assets={assetCatalog}
              onSelect={onChangeFrom}
            />

            <input
              type="number"
              min="0"
              step="any"
              value={amountInput}
              onChange={(e) => handleAmountChange(e.target.value)}
              aria-label="Amount"
              className={`neu-input min-h-[52px] min-w-0 flex-1 px-3 py-2 text-right font-mono text-2xl font-bold leading-tight tabular-nums sm:text-3xl ${
                amountError ? 'border-[#B91C1C]' : ''
              }`}
            />
          </div>
          {amountError && (
            <p className="mt-1.5 text-right text-[11px] font-bold text-[#B91C1C]">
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
                className={`neu-btn px-3 py-1 font-mono text-xs font-bold tabular-nums ${
                  amountInput === String(chip)
                    ? 'bg-[#0369A1] text-white'
                    : 'bg-[#FFFFFF] text-[#111111]'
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
            className="neu-btn inline-flex items-center gap-1.5 bg-[#FDE047] px-3.5 py-1.5 text-xs font-bold uppercase text-[#111111]"
          >
            <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Swap</span>
          </button>
        </div>

        {/* To box */}
        <div className="min-h-[104px] border-2 border-[#111111] bg-[#FFF8E7] p-3.5 shadow-[3px_3px_0_#111111]">
          <div className="flex min-h-[24px] flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-1.5 text-[11px] font-bold uppercase text-[#3F3F46]">
            <span>To (Live Output)</span>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums text-[#111111]">
                1 {fromCode} ={' '}
                {unitRate !== null ? formatConvertedValue(unitRate) : '—'}{' '}
                {toCode}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyRate()}
                disabled={output === null}
                title="Copy converted value"
                aria-label="Copy converted value"
                className="inline-flex items-center gap-1 border border-[#111111] bg-[#FFFFFF] px-1.5 py-0.5 text-[10px] font-bold text-[#111111] hover:bg-[#FDE047] disabled:opacity-40"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy</span>
              </button>
            </div>
          </div>
          <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <NeoBrutalAssetPicker
              label="To Currency"
              selectedCode={toCode}
              assets={assetCatalog}
              onSelect={onChangeTo}
            />

            <div
              className={`min-h-[52px] min-w-0 flex-1 truncate border-2 border-[#111111] bg-[#FFFFFF] px-3 py-2 text-right font-mono text-2xl font-bold leading-tight tabular-nums sm:text-3xl ${
                flashDir === 'up'
                  ? 'animate-tick-up text-[#047857]'
                  : flashDir === 'down'
                    ? 'animate-tick-down text-[#B91C1C]'
                    : 'text-[#111111]'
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
            className="neu-btn flex flex-1 items-center justify-center gap-2 bg-[#0369A1] py-2.5 text-xs font-bold uppercase text-white"
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            <span>Sync Latest Spot</span>
          </button>

          {onOpenCopilot && (
            <button
              type="button"
              onClick={onOpenCopilot}
              className="neu-btn flex flex-1 items-center justify-center gap-2 bg-[#84CC16] py-2.5 text-xs font-bold uppercase text-[#111111]"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Ask AI: {fromCode} → {toCode}?</span>
            </button>
          )}
        </div>
      </div>

      {/* PRO FEATURE 3: 6-Currency Batch Converter + Bank/FX Hidden Fee Simulator */}
      <div className="neu-card relative min-h-[218px] overflow-hidden p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3">
          <div className="flex border-2 border-[#111111] bg-[#F7F6F2] p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setProTab('batch')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${
                proTab === 'batch'
                  ? 'bg-[#0369A1] text-white'
                  : 'text-[#111111]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>6-Currency Batch</span>
            </button>
            <button
              type="button"
              onClick={() => setProTab('fees')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${
                proTab === 'fees'
                  ? 'bg-[#FDE047] text-[#111111]'
                  : 'text-[#111111]'
              }`}
            >
              <Percent className="h-3.5 w-3.5" />
              <span>Hidden Bank Fee Simulator</span>
            </button>
          </div>

          {proTab === 'batch' && proGate.allowed && (
            <button
              type="button"
              onClick={() => void handleCopyAllBatch()}
              className="neu-btn inline-flex items-center gap-1 bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-bold uppercase text-[#111111]"
            >
              <Copy className="h-3 w-3" />
              <span>Copy All 6</span>
            </button>
          )}
        </div>

        <div className={!proGate.allowed ? 'select-none blur-sm' : ''}>
          {proTab === 'batch' ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {batchResults.map((row, idx) => (
                <div
                  key={`${row.code}-${idx}`}
                  className="border-2 border-[#111111] bg-[#F7F6F2] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="border border-[#111111] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#111111]">
                      {row.code}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingSlot(editingSlot === idx ? null : idx)
                      }
                      className="text-[10px] font-bold text-[#0369A1] hover:underline"
                    >
                      {editingSlot === idx ? 'Done' : 'Change'}
                    </button>
                  </div>

                  {editingSlot === idx ? (
                    <div className="mt-2">
                      <NeoBrutalAssetPicker
                        label={`Batch Target ${idx + 1}`}
                        selectedCode={row.code}
                        assets={assetCatalog}
                        onSelect={(nextCode) => {
                          setBatchTargets((prev) =>
                            prev.map((c, i) => (i === idx ? nextCode : c)),
                          );
                          setEditingSlot(null);
                        }}
                      />
                    </div>
                  ) : (
                    <div className="mt-2 truncate font-mono text-base font-extrabold text-[#111111] tabular-nums">
                      {formatConvertedValue(row.output)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {FEE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setFeePctInput(String(preset.pct))}
                    className={`neu-btn px-2.5 py-1 text-[11px] font-bold ${
                      Number(feePctInput) === preset.pct
                        ? 'bg-[#0369A1] text-white'
                        : 'bg-[#FFFFFF] text-[#111111]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold">Custom %:</span>
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.1"
                    value={feePctInput}
                    onChange={(e) => setFeePctInput(e.target.value)}
                    aria-label="Custom bank fee percentage"
                    className="neu-input w-20 px-2 py-1 text-xs font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid gap-3 border-2 border-[#111111] bg-[#FFF8E7] p-3.5 font-mono tabular-nums sm:grid-cols-3">
                <div>
                  <div className="text-[10px] font-bold text-[#3F3F46]">
                    INTERBANK SPOT
                  </div>
                  <div className="text-base font-extrabold text-[#111111]">
                    {formatConvertedValue(feeComparison.grossTarget)} {toCode}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-[#3F3F46]">
                    NET YOU RECEIVE
                  </div>
                  <div className="text-base font-extrabold text-[#047857]">
                    {formatConvertedValue(feeComparison.netTarget)} {toCode}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-[#991B1B]">
                    HIDDEN MARKUP LOST ({feeComparison.pct}%)
                  </div>
                  <div className="text-base font-extrabold text-[#B91C1C]">
                    -{formatConvertedValue(feeComparison.lostTarget)} {toCode}
                  </div>
                  <div className="text-[10px] text-[#3F3F46]">
                    (-{formatConvertedValue(feeComparison.lostSource)} {fromCode})
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {!proGate.allowed && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFFDF7]/70 p-4 text-center">
            <button
              type="button"
              onClick={onUnlockPro}
              className="neu-btn inline-flex items-center gap-1.5 bg-[#FDE047] px-4 py-2 text-xs font-bold uppercase text-[#111111]"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>[UNLOCK WITH PRO] — Batch &amp; Bank Fee Simulator</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
