import {
  METAL_CHART_CODES,
  chartSymbolToAssetCode,
  isCryptoChartSymbol,
  toChartSymbol,
  type AssetCatalogItem,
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
import { NeoBrutalAssetPicker } from '../components/NeoBrutalAssetPicker';
import { ProChart } from '../components/ProChart';
import { ProTradersPlaybook } from '../components/ProTradersPlaybook';
import { QuantStrip } from '../components/QuantStrip';
import { RiskBacktestToolkit } from '../components/RiskBacktestToolkit';

interface ChartAiPageProps {
  symbol: string;
  cryptoCatalog: DynamicTickerItem[];
  assetCatalog: AssetCatalogItem[];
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
  onOpenAuth?: (reason?: string) => void;
  onOpenCopilot: () => void;
  onSaveReport?: (report: DeskReport) => void;
  savingReport?: boolean;
  savedReportSuccess?: boolean;
  playbookSectionRef?: React.RefObject<HTMLDivElement | null>;
}

export function ChartAiPage({
  symbol,
  cryptoCatalog,
  assetCatalog,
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
  onOpenAuth,
  onOpenCopilot,
  onSaveReport,
  savingReport,
  savedReportSuccess,
  playbookSectionRef,
}: ChartAiPageProps) {
  const isCrypto = isCryptoChartSymbol(symbol);
  const assetCode = chartSymbolToAssetCode(symbol);
  const isMetal = METAL_CHART_CODES.has(assetCode) && !isCrypto;

  const dynamicMatch = cryptoCatalog.find((c) => c.symbol === symbol);
  const catalogMatch = assetCatalog.find((a) => a.code === assetCode);

  const fiatRate =
    !isCrypto && !isMetal && assetCode !== 'USD'
      ? fiatRates?.rates[assetCode.toLowerCase()]
      : undefined;

  const spotPrice =
    ticker?.price ??
    telemetry?.price ??
    dynamicMatch?.priceUsd ??
    (isMetal ? catalogMatch?.priceUsd : fiatRate) ??
    candles[candles.length - 1]?.close ??
    0;

  const displayDecimals =
    spotPrice >= 1000
      ? 2
      : spotPrice >= 1
        ? 4
        : spotPrice >= 0.01
          ? 5
          : spotPrice >= 0.0001
            ? 6
            : 8;

  const candleFirst = candles[0]?.close ?? 0;
  const candleLast = candles[candles.length - 1]?.close ?? 0;
  const derivedPct =
    candleFirst > 0 && candleLast > 0
      ? ((candleLast - candleFirst) / candleFirst) * 100
      : 0;
  const pct = ticker?.changePercent24h ?? derivedPct;
  const up = pct >= 0;
  const showDollarSign = isCrypto || isMetal;

  return (
    <div className="space-y-6">
      <div className="neu-card flex flex-wrap items-center justify-between gap-3 bg-[#FFF8E7] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[210px] sm:min-w-[240px]">
            <NeoBrutalAssetPicker
              selectedCode={assetCode}
              assets={assetCatalog}
              onSelect={(code) => {
                const picked = assetCatalog.find((a) => a.code === code);
                onSymbolChange(toChartSymbol(code, picked?.category));
              }}
            />
          </div>

          <div className="font-mono tabular-nums">
            <div className="text-xl font-bold text-[#111111] sm:text-2xl">
              {spotPrice > 0
                ? `${showDollarSign ? '$' : ''}${spotPrice.toLocaleString('en-US', {
                    minimumFractionDigits: displayDecimals,
                    maximumFractionDigits: displayDecimals,
                  })}${!showDollarSign && assetCode !== 'USD' ? ` ${assetCode}` : ''}`
                : '—'}
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className={up ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                {up ? '+' : ''}
                {pct.toFixed(2)}% ({isCrypto ? '24h' : timeframe})
              </span>
              <span className="uppercase text-[#52525B]">
                • {ticker ? ticker.source : isMetal ? 'Metal Spot' : 'FX Live'}
              </span>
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
            onOpenAuth={onOpenAuth}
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
            asset={assetCode}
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
          onOpenAuth={onOpenAuth}
        />
      </div>
    </div>
  );
}
