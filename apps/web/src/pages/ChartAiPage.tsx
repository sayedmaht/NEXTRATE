import {
  DEFAULT_CRYPTO_PAIRS,
  type Candle,
  type CrowdOdd,
  type DeskMode,
  type DeskReport,
  type DynamicTickerItem,
  type FiatRates,
  type QuantTelemetry,
  type Ticker,
  type Timeframe,
  type UserProfile,
} from '@nextrate/shared';
import { MessageSquareText } from 'lucide-react';
import {
  AiMarketDesk,
  type DeskStreamState,
} from '../components/AiMarketDesk';
import { CrowdOddsCard } from '../components/CrowdOddsCard';
import { MtfConfluenceCard } from '../components/MtfConfluenceCard';
import { ProChart } from '../components/ProChart';
import { ProTradersPlaybook } from '../components/ProTradersPlaybook';
import { QuantStrip } from '../components/QuantStrip';
import { RiskBacktestToolkit } from '../components/RiskBacktestToolkit';

interface ChartAiPageProps {
  symbol: string;
  cryptoCatalog: DynamicTickerItem[];
  timeframe: Timeframe;
  candles: Candle[];
  latestCandle: Candle | null;
  candlesLoading: boolean;
  ticker: Ticker | undefined;
  fiatRates: FiatRates | null;
  telemetry: QuantTelemetry | null;
  deskMode: DeskMode;
  deskState: DeskStreamState;
  odds: CrowdOdd[];
  oddsLoading: boolean;
  profile: UserProfile | null;
  accessToken: string | null;
  onSymbolChange: (symbol: string) => void;
  onTimeframeChange: (tf: Timeframe) => void;
  onDeskModeChange: (mode: DeskMode) => void;
  onRunDesk: () => void;
  onOpenProModal: () => void;
  onOpenCopilot: () => void;
  onSaveReport?: (report: DeskReport) => void;
  savingReport?: boolean;
  savedReportSuccess?: boolean;
  playbookSectionRef?: React.RefObject<HTMLDivElement | null>;
}

export function ChartAiPage({
  symbol,
  cryptoCatalog,
  timeframe,
  candles,
  latestCandle,
  candlesLoading,
  ticker,
  fiatRates,
  telemetry,
  deskMode,
  deskState,
  odds,
  oddsLoading,
  profile,
  accessToken,
  onSymbolChange,
  onTimeframeChange,
  onDeskModeChange,
  onRunDesk,
  onOpenProModal,
  onOpenCopilot,
  onSaveReport,
  savingReport,
  savedReportSuccess,
  playbookSectionRef,
}: ChartAiPageProps) {
  const pairMeta =
    DEFAULT_CRYPTO_PAIRS.find((p) => p.symbol === symbol) ??
    DEFAULT_CRYPTO_PAIRS[0];
  const dynamicMatch = cryptoCatalog.find((c) => c.symbol === symbol);
  const displayBase = dynamicMatch?.code ?? symbol.replace(/USDT$/, '');
  const spotPrice = ticker?.price ?? telemetry?.price ?? dynamicMatch?.priceUsd ?? 0;
  const displayDecimals = spotPrice > 0 && spotPrice < 1 ? 5 : pairMeta.decimals;
  const pct = ticker?.changePercent24h ?? 0;
  const up = pct >= 0;

  return (
    <div className="space-y-6">
      <div className="neu-card flex flex-wrap items-center justify-between gap-3 bg-[#FFF8E7] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={symbol}
            onChange={(e) => onSymbolChange(e.target.value)}
            aria-label="Select Trading Pair"
            className="neu-input max-w-[260px] px-3 py-2 text-sm font-bold"
          >
            {cryptoCatalog.length > 0
              ? cryptoCatalog.map((c) => (
                  <option key={c.symbol} value={c.symbol}>
                    {c.code}/USDT — {c.name}
                  </option>
                ))
              : DEFAULT_CRYPTO_PAIRS.map((p) => (
                  <option key={p.symbol} value={p.symbol}>
                    {p.base}/{p.quote} — {p.name}
                  </option>
                ))}
          </select>

          <div className="font-mono tabular-nums">
            <div className="text-xl font-bold text-[#111111] sm:text-2xl">
              {spotPrice > 0
                ? `$${spotPrice.toLocaleString('en-US', {
                    minimumFractionDigits: displayDecimals,
                    maximumFractionDigits: displayDecimals,
                  })}`
                : '—'}
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className={up ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                {up ? '+' : ''}
                {pct.toFixed(2)}% (24h)
              </span>
              {ticker && (
                <span className="uppercase text-[#52525B]">
                  • {ticker.source}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCopilot}
          className="neu-btn inline-flex items-center gap-1.5 bg-[#84CC16] px-3.5 py-2 text-xs font-bold uppercase text-[#111111]"
        >
          <MessageSquareText className="h-4 w-4" />
          <span>Ask AI Copilot</span>
        </button>
      </div>

      {/* Main Split Pane */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-5 xl:col-span-7">
          <ProChart
            symbol={symbol}
            timeframe={timeframe}
            candles={candles}
            latestCandle={latestCandle}
            aiLevels={deskState.verdict?.levels ?? null}
            loading={candlesLoading}
            onTimeframeChange={onTimeframeChange}
          />
          <QuantStrip telemetry={telemetry} />
          <MtfConfluenceCard
            symbol={symbol}
            profile={profile}
            onUnlockPro={onOpenProModal}
          />
        </div>

        <div className="min-w-0 space-y-5 xl:col-span-5">
          <AiMarketDesk
            symbol={symbol}
            telemetry={telemetry}
            mode={deskMode}
            onModeChange={onDeskModeChange}
            deskState={deskState}
            profile={profile}
            onRunDesk={onRunDesk}
            onOpenProModal={onOpenProModal}
            onSaveReport={onSaveReport}
            savingReport={savingReport}
            savedReportSuccess={savedReportSuccess}
          />

          <RiskBacktestToolkit
            symbol={symbol}
            spotPrice={spotPrice}
            aiLevels={deskState.verdict?.levels ?? null}
            fiatRates={fiatRates}
            profile={profile}
            onUnlockPro={onOpenProModal}
          />

          <CrowdOddsCard
            asset={displayBase}
            odds={odds}
            loading={oddsLoading}
          />
        </div>
      </div>

      {/* PRO FEATURE 7: Pro Traders' Playbook */}
      <div ref={playbookSectionRef}>
        <ProTradersPlaybook
          symbol={symbol}
          timeframe={timeframe}
          spotPrice={spotPrice}
          candles={candles}
          profile={profile}
          accessToken={accessToken}
          onUnlockPro={onOpenProModal}
        />
      </div>
    </div>
  );
}
