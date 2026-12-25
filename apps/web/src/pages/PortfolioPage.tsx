import { useMemo, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';
import type {
  AssetCatalogItem,
  FiatRates,
  PortfolioHolding,
  Ticker,
  UserProfile,
} from '@nextrate/shared';
import {
  Briefcase,
  Crown,
  Download,
  Loader2,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import { NeoBrutalAssetPicker } from '../components/NeoBrutalAssetPicker';
import { canUseFeature } from '../lib/entitlements';
import { getUsdPriceForAsset } from '../lib/fiatEngine';

interface PortfolioPageProps {
  isSignedIn: boolean;
  profile: UserProfile | null;
  holdings: PortfolioHolding[];
  tickers: Record<string, Ticker>;
  fiatRates: FiatRates | null;
  assetCatalog: AssetCatalogItem[];
  onRequireAuth: (reason: string) => void;
  onUnlockPro: () => void;
  onCreateHolding: (params: {
    assetCode: string;
    assetCategory: 'crypto' | 'fiat' | 'metal';
    quantity: number;
    avgBuyPriceUsd: number;
    notes?: string;
  }) => Promise<void>;
  onDeleteHolding: (holding: PortfolioHolding) => void;
}

const HoldingSchema = z.object({
  quantity: z
    .string()
    .trim()
    .refine((v) => Number.isFinite(Number(v)) && Number(v) > 0, 'Quantity must be > 0'),
  avgBuyPriceUsd: z
    .string()
    .trim()
    .refine((v) => v === '' || (Number.isFinite(Number(v)) && Number(v) >= 0), 'Avg buy price must be >= 0'),
});

const BASE_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'AED'] as const;

export function PortfolioPage({
  isSignedIn,
  profile,
  holdings,
  tickers,
  fiatRates,
  assetCatalog,
  onRequireAuth,
  onUnlockPro,
  onCreateHolding,
  onDeleteHolding,
}: PortfolioPageProps) {
  const proGate = canUseFeature(profile, 'portfolio_tracker');
  const [baseCurrency, setBaseCurrency] =
    useState<(typeof BASE_CURRENCIES)[number]>('USD');
  const [assetCode, setAssetCode] = useState('BTC');
  const [quantity, setQuantity] = useState('');
  const [avgBuy, setAvgBuy] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedCatalogItem = useMemo(
    () =>
      assetCatalog.find((a) => a.code === assetCode) ?? {
        code: assetCode,
        name: assetCode,
        category: 'crypto' as const,
        symbolChar: assetCode,
        priceUsd: null,
        change24h: null,
        keywords: '',
      },
    [assetCatalog, assetCode],
  );

  const baseRatePerUsd =
    baseCurrency === 'USD'
      ? 1
      : fiatRates?.rates[baseCurrency.toLowerCase()] ?? 1;

  const valuedRows = useMemo(() => {
    return holdings.map((h) => {
      const liveUsd =
        getUsdPriceForAsset(h.asset_code, tickers, fiatRates) ??
        h.avg_buy_price_usd;
      const valueUsd = h.quantity * liveUsd;
      const costUsd = h.quantity * h.avg_buy_price_usd;
      const pnlUsd = h.avg_buy_price_usd > 0 ? valueUsd - costUsd : 0;
      const pnlPct = costUsd > 0 ? (pnlUsd / costUsd) * 100 : 0;
      return {
        ...h,
        liveUsd,
        valueUsd,
        valueBase: valueUsd * baseRatePerUsd,
        pnlUsd,
        pnlPct,
      };
    });
  }, [holdings, tickers, fiatRates, baseRatePerUsd]);

  const totals = useMemo(() => {
    let totalUsd = 0;
    let totalCostUsd = 0;
    let cryptoUsd = 0;
    let fiatUsd = 0;
    let metalUsd = 0;

    for (const r of valuedRows) {
      totalUsd += r.valueUsd;
      if (r.avg_buy_price_usd > 0) {
        totalCostUsd += r.quantity * r.avg_buy_price_usd;
      }
      if (r.asset_category === 'crypto') cryptoUsd += r.valueUsd;
      else if (r.asset_category === 'metal') metalUsd += r.valueUsd;
      else fiatUsd += r.valueUsd;
    }

    const totalPnlUsd = totalCostUsd > 0 ? totalUsd - totalCostUsd : 0;
    const totalPnlPct =
      totalCostUsd > 0 ? (totalPnlUsd / totalCostUsd) * 100 : 0;

    const denom = Math.max(1e-9, totalUsd);
    return {
      totalBase: totalUsd * baseRatePerUsd,
      totalPnlBase: totalPnlUsd * baseRatePerUsd,
      totalPnlPct,
      cryptoPct: totalUsd > 0 ? (cryptoUsd / denom) * 100 : 0,
      fiatPct: totalUsd > 0 ? (fiatUsd / denom) * 100 : 0,
      metalPct: totalUsd > 0 ? (metalUsd / denom) * 100 : 0,
    };
  }, [valuedRows, baseRatePerUsd]);

  if (!isSignedIn) {
    return (
      <div className="neu-card-lg mx-auto max-w-lg bg-[#FFF8E7] p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-[#111111] bg-[#FDE047] text-[#111111] shadow-[3px_3px_0_#111111]">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold uppercase text-[#111111]">
          Unified Crypto + Fiat + Gold Portfolio
        </h2>
        <p className="mt-2 text-xs font-medium text-[#52525B]">
          Sign in to track live net worth across 500+ assets, unrealized P&amp;L,
          and export CSV statements.
        </p>
        <button
          type="button"
          onClick={() =>
            onRequireAuth('Sign in to manage your multi-asset Portfolio.')
          }
          className="neu-btn mt-5 bg-[#0095FF] px-5 py-2.5 text-xs font-bold uppercase text-white"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!proGate.allowed && holdings.length >= 2) {
      onUnlockPro();
      return;
    }

    const parsed = HoldingSchema.safeParse({
      quantity,
      avgBuyPriceUsd: avgBuy,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid holding values');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await onCreateHolding({
        assetCode,
        assetCategory: selectedCatalogItem.category,
        quantity: Number(parsed.data.quantity),
        avgBuyPriceUsd: Number(parsed.data.avgBuyPriceUsd || 0),
        notes: notes.trim() || undefined,
      });
      setQuantity('');
      setAvgBuy('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    if (!proGate.allowed) {
      onUnlockPro();
      return;
    }
    const headers = [
      'Asset',
      'Category',
      'Quantity',
      'AvgBuyUSD',
      'LiveUSD',
      `Value(${baseCurrency})`,
      'PnL(%)',
      'Notes',
    ];
    const lines = [
      headers.join(','),
      ...valuedRows.map((r) =>
        [
          r.asset_code,
          r.asset_category,
          r.quantity,
          r.avg_buy_price_usd,
          r.liveUsd.toFixed(6),
          r.valueBase.toFixed(2),
          r.pnlPct.toFixed(2),
          JSON.stringify(r.notes ?? ''),
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nextrate-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Portfolio CSV exported');
  };

  return (
    <div className="space-y-6">
      {/* Top Net Worth + Allocation Summary */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="neu-card-lg bg-[#FFFFFF] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-[#0095FF]" />
              <span className="text-xs font-bold uppercase text-[#52525B]">
                Live Net Worth ({baseCurrency})
              </span>
            </div>

            <div className="flex items-center gap-1">
              {BASE_CURRENCIES.map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setBaseCurrency(cur)}
                  className={`border-2 border-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold ${
                    baseCurrency === cur
                      ? 'bg-[#0095FF] text-white'
                      : 'bg-[#F7F6F2] text-[#111111]'
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline gap-3 font-mono tabular-nums">
            <span className="text-3xl font-extrabold text-[#111111]">
              {totals.totalBase.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              {baseCurrency}
            </span>
            <span
              className={`border-2 border-[#111111] px-2 py-0.5 text-xs font-bold ${
                totals.totalPnlPct >= 0
                  ? 'bg-[#DCFCE7] text-[#15803D]'
                  : 'bg-[#FFE4E6] text-[#BE123C]'
              }`}
            >
              {totals.totalPnlPct >= 0 ? '+' : ''}
              {totals.totalPnlPct.toFixed(2)}% P&amp;L
            </span>
          </div>

          {/* Allocation Bar */}
          <div className="mt-4">
            <div className="flex h-4 overflow-hidden border-2 border-[#111111] bg-[#F7F6F2]">
              <div
                style={{ width: `${totals.cryptoPct}%` }}
                className="bg-[#FDE047]"
                title={`Crypto ${totals.cryptoPct.toFixed(1)}%`}
              />
              <div
                style={{ width: `${totals.fiatPct}%` }}
                className="bg-[#BAE6FD]"
                title={`Fiat ${totals.fiatPct.toFixed(1)}%`}
              />
              <div
                style={{ width: `${totals.metalPct}%` }}
                className="bg-[#FED7AA]"
                title={`Metals ${totals.metalPct.toFixed(1)}%`}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-4 font-mono text-[11px] font-bold text-[#111111]">
              <span>🟡 Crypto: {totals.cryptoPct.toFixed(1)}%</span>
              <span>🔵 Fiat: {totals.fiatPct.toFixed(1)}%</span>
              <span>🟠 Metals: {totals.metalPct.toFixed(1)}%</span>
            </div>
          </div>
        </div>

        {/* Add Holding Card */}
        <div className="neu-card bg-[#F7F6F2] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold uppercase text-[#111111]">
              Add Holding ({proGate.allowed ? 'Unlimited' : `${holdings.length}/2 Free`})
            </h3>
            <button
              type="button"
              onClick={handleExportCsv}
              className="neu-btn inline-flex items-center gap-1 bg-[#FFFFFF] px-2.5 py-1 text-[10px] font-bold uppercase text-[#111111]"
            >
              <Download className="h-3 w-3" />
              <span>CSV</span>
            </button>
          </div>

          <form onSubmit={handleAdd} noValidate className="mt-3 space-y-2.5">
            <NeoBrutalAssetPicker
              label="Holding Asset"
              selectedCode={assetCode}
              assets={assetCatalog}
              onSelect={setAssetCode}
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="any"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setFormError(null);
                }}
                placeholder="Quantity"
                className="neu-input px-3 py-2 text-xs font-bold tabular-nums"
              />
              <input
                type="number"
                step="any"
                value={avgBuy}
                onChange={(e) => {
                  setAvgBuy(e.target.value);
                  setFormError(null);
                }}
                placeholder="Avg Buy USD"
                className="neu-input px-3 py-2 text-xs font-bold tabular-nums"
              />
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note (e.g. Cold Wallet)"
              className="neu-input w-full px-3 py-2 text-xs font-medium"
            />

            {formError && (
              <p className="text-[11px] font-bold text-[#DC2626]">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="neu-btn flex w-full items-center justify-center gap-1.5 bg-[#0095FF] py-2 text-xs font-bold uppercase text-white disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : !proGate.allowed && holdings.length >= 2 ? (
                <Crown className="h-3.5 w-3.5" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>
                {!proGate.allowed && holdings.length >= 2
                  ? 'Unlock Unlimited Holdings (Pro)'
                  : 'Add to Portfolio'}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* Holdings Table */}
      <div className="neu-card p-5">
        <h3 className="font-display text-base font-bold uppercase text-[#111111]">
          Holdings Ledger ({valuedRows.length})
        </h3>
        {valuedRows.length === 0 ? (
          <p className="mt-3 text-xs font-medium text-[#52525B]">
            No holdings yet. Add crypto, fiat, or gold above to track live net
            worth.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {valuedRows.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 border border-[#E4E4E7] bg-[#FFFFFF] px-3.5 py-2.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-extrabold text-[#111111]">
                      {row.asset_code}
                    </span>
                    <span className="border border-[#111111] bg-[#F7F6F2] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                      {row.asset_category}
                    </span>
                    {row.notes && (
                      <span className="text-[11px] text-[#52525B]">
                        • {row.notes}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#52525B] tabular-nums">
                    Qty {row.quantity} • Avg Buy ${row.avg_buy_price_usd}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-extrabold text-[#111111]">
                      {row.valueBase.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      {baseCurrency}
                    </div>
                    {row.avg_buy_price_usd > 0 && (
                      <div
                        className={`text-[11px] font-bold ${
                          row.pnlPct >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {row.pnlPct >= 0 ? '+' : ''}
                        {row.pnlPct.toFixed(2)}%
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteHolding(row)}
                    className="neu-btn bg-[#FFE4E6] p-1.5 text-[#BE123C]"
                    aria-label={`Delete ${row.asset_code} holding`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
