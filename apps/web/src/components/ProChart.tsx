import { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  formatChartPairLabel,
  type Candle,
  type ChartLevels,
  type Timeframe,
} from '@nextrate/shared';
import { Eye, EyeOff } from 'lucide-react';

interface ProChartProps {
  symbol: string;
  timeframe: Timeframe;
  candles: Candle[];
  latestCandle: Candle | null;
  aiLevels: ChartLevels | null;
  loading: boolean;
  onTimeframeChange: (tf: Timeframe) => void;
}

const TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: '1m', label: '1m' },
  { id: '5m', label: '5m' },
  { id: '15m', label: '15m' },
  { id: '1h', label: '1H' },
  { id: '4h', label: '4H' },
  { id: '1d', label: '1D' },
];

export function ProChart({
  symbol,
  timeframe,
  candles,
  latestCandle,
  aiLevels,
  loading,
  onTimeframeChange,
}: ProChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastPlottedTimeRef = useRef<number>(0);

  const [showAiLevels, setShowAiLevels] = useState(true);
  const [precision, setPrecision] = useState(2);
  const [hud, setHud] = useState<{
    price: number;
    open: number;
    high: number;
    low: number;
    close: number;
    time: string;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#1A1A1A',
        fontFamily: "'Space Mono', monospace",
      },
      grid: {
        vertLines: { color: 'rgba(26, 26, 26, 0.08)' },
        horzLines: { color: 'rgba(26, 26, 26, 0.08)' },
      },
      crosshair: {
        vertLine: {
          color: '#3B82F6',
          labelBackgroundColor: '#1A1A1A',
        },
        horzLine: {
          color: '#3B82F6',
          labelBackgroundColor: '#1A1A1A',
        },
      },
      rightPriceScale: {
        borderColor: '#1A1A1A',
      },
      timeScale: {
        borderColor: '#1A1A1A',
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#16A34A',
      downColor: '#DC2626',
      borderVisible: true,
      borderUpColor: '#1A1A1A',
      borderDownColor: '#1A1A1A',
      wickUpColor: '#1A1A1A',
      wickDownColor: '#1A1A1A',
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.82,
        bottom: 0,
      },
    });

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHud(null);
        return;
      }
      const data = param.seriesData.get(candleSeries) as
        | { open?: number; high?: number; low?: number; close?: number }
        | undefined;
      if (!data || typeof data.close !== 'number') {
        setHud(null);
        return;
      }
      const ts =
        typeof param.time === 'number'
          ? new Date(param.time * 1000).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : String(param.time);
      setHud({
        price: data.close,
        open: data.open ?? data.close,
        high: data.high ?? data.close,
        low: data.low ?? data.close,
        close: data.close,
        time: ts,
      });
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      priceLinesRef.current = [];
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) {
      return;
    }

    if (candles.length === 0) {
      lastPlottedTimeRef.current = 0;
      candleSeriesRef.current.setData([]);
      volumeSeriesRef.current.setData([]);
      return;
    }

    const byTime = new Map<number, Candle>();
    for (const c of candles) {
      if (Number.isFinite(c.time) && c.close > 0) {
        byTime.set(c.time, c);
      }
    }
    const ordered = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
    const refPrice = ordered[ordered.length - 1]?.close ?? 1;
    const nextPrecision =
      refPrice >= 1000
        ? 2
        : refPrice >= 1
          ? 4
          : refPrice >= 0.01
            ? 5
            : refPrice >= 0.0001
              ? 6
              : 8;
    setPrecision(nextPrecision);

    candleSeriesRef.current.applyOptions({
      priceFormat: {
        type: 'price',
        precision: nextPrecision,
        minMove: Math.pow(10, -nextPrecision),
      },
    });

    candleSeriesRef.current.setData(
      ordered.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    volumeSeriesRef.current.setData(
      ordered.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color:
          c.close >= c.open
            ? 'rgba(22, 163, 74, 0.35)'
            : 'rgba(220, 38, 38, 0.35)',
      })),
    );

    lastPlottedTimeRef.current = ordered[ordered.length - 1]?.time ?? 0;
    chartRef.current?.timeScale().fitContent();
  }, [candles]);

  useEffect(() => {
    if (!latestCandle || !candleSeriesRef.current || !volumeSeriesRef.current) {
      return;
    }
    if (latestCandle.time < lastPlottedTimeRef.current) {
      return;
    }
    lastPlottedTimeRef.current = latestCandle.time;

    candleSeriesRef.current.update({
      time: latestCandle.time as UTCTimestamp,
      open: latestCandle.open,
      high: latestCandle.high,
      low: latestCandle.low,
      close: latestCandle.close,
    });

    volumeSeriesRef.current.update({
      time: latestCandle.time as UTCTimestamp,
      value: latestCandle.volume,
      color:
        latestCandle.close >= latestCandle.open
          ? 'rgba(22, 163, 74, 0.4)'
          : 'rgba(220, 38, 38, 0.4)',
    });
  }, [latestCandle]);

  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      series.removePriceLine(line);
    }
    priceLinesRef.current = [];

    if (!aiLevels || !showAiLevels) return;

    const specs = [
      { price: aiLevels.target, color: '#2563EB', title: 'AI Target' },
      { price: aiLevels.resistance, color: '#D97706', title: 'AI Resistance' },
      { price: aiLevels.support, color: '#16A34A', title: 'AI Support' },
      {
        price: aiLevels.invalidation,
        color: '#DC2626',
        title: 'AI Invalidation',
      },
    ];

    priceLinesRef.current = specs.map((spec) =>
      series.createPriceLine({
        price: spec.price,
        color: spec.color,
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: spec.title,
      }),
    );
  }, [aiLevels, showAiLevels, candles]);

  const activeBar =
    hud ??
    (candles[candles.length - 1]
      ? {
          price: candles[candles.length - 1].close,
          open: candles[candles.length - 1].open,
          high: candles[candles.length - 1].high,
          low: candles[candles.length - 1].low,
          close: candles[candles.length - 1].close,
          time: 'Latest',
        }
      : null);

  return (
    <div className="neu-card-lg p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => onTimeframeChange(tf.id)}
              className={`neu-btn px-2.5 py-1 text-xs font-bold ${
                timeframe === tf.id
                  ? 'bg-[#3B82F6] text-white'
                  : 'bg-[#FFFFFF] text-[#1A1A1A]'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {aiLevels && (
            <button
              type="button"
              onClick={() => setShowAiLevels((v) => !v)}
              className={`neu-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold uppercase ${
                showAiLevels
                  ? 'bg-[#FACC15] text-[#1A1A1A]'
                  : 'bg-[#FFFFFF] text-[#52525B]'
              }`}
            >
              {showAiLevels ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              <span>{showAiLevels ? 'Hide AI Levels' : 'Show AI Levels'}</span>
            </button>
          )}
          <span className="border-2 border-[#1A1A1A] bg-[#FFF8E7] px-2.5 py-1 text-[11px] font-bold text-[#1A1A1A]">
            {formatChartPairLabel(symbol)}
          </span>
        </div>
      </div>

      {activeBar && (
        <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-2 border-[#1A1A1A] bg-[#FFF8E7] px-3 py-1.5 text-[11px] font-bold text-[#52525B] tabular-nums">
          <span className="text-[#1A1A1A]">{activeBar.time}</span>
          <span>
            O <strong className="text-[#1A1A1A]">{activeBar.open.toFixed(precision)}</strong>
          </span>
          <span>
            H <strong className="text-[#16A34A]">{activeBar.high.toFixed(precision)}</strong>
          </span>
          <span>
            L <strong className="text-[#DC2626]">{activeBar.low.toFixed(precision)}</strong>
          </span>
          <span>
            C <strong className="text-[#1A1A1A]">{activeBar.close.toFixed(precision)}</strong>
          </span>
        </div>
      )}

      <div
        data-lenis-prevent
        className="relative h-[320px] w-full touch-pan-y select-none border-2 border-[#1A1A1A] bg-[#FFFFFF] sm:h-[380px]"
      >
        <div ref={containerRef} className="h-full w-full" />
        {loading && candles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#FFFDF7]/85 text-xs font-bold uppercase text-[#1A1A1A]">
            Loading live market candles…
          </div>
        )}
      </div>
    </div>
  );
}
