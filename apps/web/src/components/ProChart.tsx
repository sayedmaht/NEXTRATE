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
import type { Candle, ChartLevels, Timeframe } from '@nextrate/shared';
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

  const [showAiLevels, setShowAiLevels] = useState(true);
  const [hud, setHud] = useState<{
    price: number;
    open: number;
    high: number;
    low: number;
    close: number;
    time: string;
  } | null>(null);

  // Initialize Lightweight Charts v5 instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#94A3B8',
        fontFamily: "'JetBrains Mono', monospace",
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.04)' },
      },
      crosshair: {
        vertLine: {
          color: 'rgba(56, 189, 248, 0.35)',
          labelBackgroundColor: '#0F172A',
        },
        horzLine: {
          color: 'rgba(56, 189, 248, 0.35)',
          labelBackgroundColor: '#0F172A',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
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
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderVisible: false,
      wickUpColor: '#10B981',
      wickDownColor: '#F43F5E',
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

  // Load historical candles when pair/timeframe changes
  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current || candles.length === 0) {
      return;
    }

    candleSeriesRef.current.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    volumeSeriesRef.current.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color:
          c.close >= c.open
            ? 'rgba(16, 185, 129, 0.28)'
            : 'rgba(244, 63, 94, 0.28)',
      })),
    );

    chartRef.current?.timeScale().fitContent();
  }, [candles]);

  // Real-time rightmost candle update from WebSocket stream
  useEffect(() => {
    if (!latestCandle || !candleSeriesRef.current || !volumeSeriesRef.current) {
      return;
    }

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
          ? 'rgba(16, 185, 129, 0.35)'
          : 'rgba(244, 63, 94, 0.35)',
    });
  }, [latestCandle]);

  // Auto-plot AI levels via createPriceLine
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      series.removePriceLine(line);
    }
    priceLinesRef.current = [];

    if (!aiLevels || !showAiLevels) return;

    const specs: Array<{
      price: number;
      color: string;
      title: string;
    }> = [
      { price: aiLevels.target, color: '#38BDF8', title: 'AI Target' },
      { price: aiLevels.resistance, color: '#F59E0B', title: 'AI Resistance' },
      { price: aiLevels.support, color: '#10B981', title: 'AI Support' },
      {
        price: aiLevels.invalidation,
        color: '#F43F5E',
        title: 'AI Invalidation',
      },
    ];

    priceLinesRef.current = specs.map((spec) =>
      series.createPriceLine({
        price: spec.price,
        color: spec.color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: spec.title,
      }),
    );
  }, [aiLevels, showAiLevels, candles]);

  const activeBar = hud ?? (candles[candles.length - 1]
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
    <div className="glass-card rounded-3xl p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => onTimeframeChange(tf.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                timeframe === tf.id
                  ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
                  : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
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
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                showAiLevels
                  ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                  : 'border-white/10 bg-white/5 text-slate-400'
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
          <span className="rounded-lg bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
            {symbol}
          </span>
        </div>
      </div>

      {/* Crosshair OHLC HUD */}
      {activeBar && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 tabular-nums">
          <span className="text-slate-300">{activeBar.time}</span>
          <span>
            O <strong className="text-slate-200">{activeBar.open.toFixed(2)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-400">{activeBar.high.toFixed(2)}</strong>
          </span>
          <span>
            L <strong className="text-rose-400">{activeBar.low.toFixed(2)}</strong>
          </span>
          <span>
            C <strong className="text-white">{activeBar.close.toFixed(2)}</strong>
          </span>
        </div>
      )}

      {/* Touch-safe chart container (prevents Lenis scroll hijack) */}
      <div
        data-lenis-prevent
        className="relative h-[320px] w-full touch-pan-y select-none sm:h-[380px]"
      >
        <div ref={containerRef} className="h-full w-full" />
        {loading && candles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/40 text-xs text-slate-400">
            Loading live market candles…
          </div>
        )}
      </div>
    </div>
  );
}
