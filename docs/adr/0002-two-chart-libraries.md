# ADR 0002 — Two chart libraries, each with a clear job

**Status:** Accepted · 2026-12-25

## Context
PulseGrid needs professional candlestick + volume charts for markets and analytical line/bar/pie charts across dashboards, replay and benchmarks. No single lightweight library is equally strong at both financial chart semantics and general analytical composition.

## Decision
Use **TradingView Lightweight Charts 5.4** for candlestick, line and volume market charts with stable chart instances and `series.update()` incremental updates. Use **Apache ECharts 6.1** via tree-shaken `echarts/core` imports for line/bar/pie analytics. Both render to Canvas. No other chart library is introduced.

## Alternatives considered
- ECharts alone for candles (possible but requires custom series/formatters; Lightweight Charts has purpose-built OHLC/candle interaction, scales and volume).
- Recharts/Chart.js (DOM/SVG heaviness or extra library without a capability win).
- Lightweight Charts alone (would require hand-building axes, legends and multi-series/pie charts for dashboards).

## Reasoning
Each library is used for the capability it is designed for. Both keep chart instances stable and update data incrementally; neither renders DOM nodes per datum.

## Trade-offs
- Two APIs and two bundle chunks to maintain (~549 kB minified / 186 kB gzip shared ECharts chunk; Markets chunk ~195 kB).
- Styling parity requires a shared `chartTheme` palette mapped from CSS tokens.
