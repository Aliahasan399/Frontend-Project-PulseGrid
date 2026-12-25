import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle } from '../../domain/types';
import type { ResolvedTheme } from '../../domain/types';
import { chartPalette } from '../../utils/chartTheme';

export type MarketChartType = 'candles' | 'line';

interface MarketChartProps {
  candles: readonly Candle[];
  chartType: MarketChartType;
  theme: ResolvedTheme;
  accent: string;
  showGrid: boolean;
  height?: number;
  ariaLabel: string;
}

type PriceSeries = ISeriesApi<'Candlestick'> | ISeriesApi<'Line'>;
type VolumeSeries = ISeriesApi<'Histogram'>;

/**
 * Incremental TradingView Lightweight Charts wrapper (v5 API). The chart instance
 * is created once per symbol/theme/type and updated with series.update() instead of
 * rebuilding the full data set on every stream snapshot.
 */
export function MarketChart({
  candles,
  chartType,
  theme,
  accent,
  showGrid,
  height = 360,
  ariaLabel,
}: MarketChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceSeriesRef = useRef<PriceSeries | null>(null);
  const volumeSeriesRef = useRef<VolumeSeries | null>(null);
  const lastBarRef = useRef<{ time: number; open: number; high: number; low: number; close: number; volume: number } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const palette = chartPalette(theme, accent as Parameters<typeof chartPalette>[1]);
    const chart = createChart(container, {
      autoSize: true,
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: palette.muted,
        fontFamily: 'JetBrains Mono Variable, monospace',
        fontSize: 10,
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: showGrid, color: palette.grid },
        horzLines: { visible: showGrid, color: palette.grid },
      },
      rightPriceScale: {
        borderColor: palette.border,
        scaleMargins: { top: 0.08, bottom: 0.24 },
      },
      timeScale: {
        borderColor: palette.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 3,
        barSpacing: 7,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: palette.muted, width: 1, style: 2, labelBackgroundColor: palette.tooltipBg },
        horzLine: { color: palette.muted, width: 1, style: 2, labelBackgroundColor: palette.tooltipBg },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
      localization: {
        priceFormatter: (price: number) => `$${price.toFixed(2)}`,
        timeFormatter: (time: number) => {
          const date = new Date(time * 1000);
          return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        },
      },
    });
    chartRef.current = chart;

    const paletteGreen = theme === 'light' ? '#0f7a51' : '#4ade9c';
    const paletteRed = theme === 'light' ? '#c53434' : '#ff6b6b';

    if (chartType === 'candles') {
      const series = chart.addSeries(CandlestickSeries, {
        upColor: paletteGreen,
        downColor: paletteRed,
        borderVisible: false,
        wickUpColor: paletteGreen,
        wickDownColor: paletteRed,
        priceLineVisible: true,
        priceLineColor: palette.accent,
        priceLineWidth: 1,
        priceLineStyle: 2,
      });
      priceSeriesRef.current = series;
    } else {
      const series = chart.addSeries(LineSeries, {
        color: palette.accent,
        lineWidth: 2,
        priceLineVisible: true,
        priceLineColor: palette.accent,
        priceLineStyle: 2,
        crosshairMarkerRadius: 3,
        crosshairMarkerBorderColor: palette.surface,
        crosshairMarkerBackgroundColor: palette.accent,
      });
      priceSeriesRef.current = series;
    }

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volumeSeriesRef.current = volumeSeries;
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
      borderVisible: false,
    });

    // Data is loaded by the update effect below on the same commit. This keeps the
    // chart instance lifecycle independent from stream snapshot ticks.
    lastBarRef.current = null;

    return () => {
      chart.remove();
      chartRef.current = null;
      priceSeriesRef.current = null;
      volumeSeriesRef.current = null;
      lastBarRef.current = null;
    };
    // Chart lifecycle is intentionally keyed by presentation, not stream ticks.
  }, [chartType, theme, accent, showGrid, height]);

  // Seed hydration / symbol switches replace the chart instance above. When the
  // initial empty array is later filled by the worker seed, rebuild via key upstream.

  useEffect(() => {
    const series = priceSeriesRef.current;
    const volume = volumeSeriesRef.current;
    const chart = chartRef.current;
    if (!series || !volume || !chart) return;
    const last = candles[candles.length - 1];
    const previous = lastBarRef.current;
    if (!last) return;

    const up = theme === 'light' ? '#0f7a51' : '#4ade9c';
    const down = theme === 'light' ? '#c53434' : '#ff6b6b';

    if (!previous && candles.length > 1) {
      if (chartType === 'candles') {
        series.setData(
          candles.map((candle) => ({
            time: candle.time as UTCTimestamp,
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close,
          })),
        );
      } else {
        series.setData(
          candles.map((candle) => ({ time: candle.time as UTCTimestamp, value: candle.close })),
        );
      }
      volume.setData(
        candles.map((candle) => ({
          time: candle.time as UTCTimestamp,
          value: candle.volume,
          color: candle.close >= candle.open ? `${up}55` : `${down}55`,
        })),
      );
      chart.timeScale().fitContent();
      lastBarRef.current = { ...last };
      return;
    }

    if (!previous || last.time > previous.time) {
      if (chartType === 'candles') {
        series.update({
          time: last.time as UTCTimestamp,
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
        });
      } else {
        series.update({ time: last.time as UTCTimestamp, value: last.close });
      }
      volume.update({
        time: last.time as UTCTimestamp,
        value: last.volume,
        color: last.close >= last.open ? `${up}55` : `${down}55`,
      });
      if (!chart.timeScale().getVisibleLogicalRange()) chart.timeScale().fitContent();
    } else if (
      last.time === previous.time &&
      (last.close !== previous.close ||
        last.high !== previous.high ||
        last.low !== previous.low ||
        last.open !== previous.open ||
        last.volume !== previous.volume)
    ) {
      if (chartType === 'candles') {
        series.update({
          time: last.time as UTCTimestamp,
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
        });
      } else {
        series.update({ time: last.time as UTCTimestamp, value: last.close });
      }
      volume.update({
        time: last.time as UTCTimestamp,
        value: last.volume,
        color: last.close >= last.open ? `${up}55` : `${down}55`,
      });
    }
    lastBarRef.current = { ...last };
  }, [candles, chartType, theme, accent, showGrid, height]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel}
      style={{ width: '100%', height, position: 'relative' }}
      className="market-chart"
    />
  );
}
