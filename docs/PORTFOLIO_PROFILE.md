# PulseGrid — Portfolio Profile

Live demo: <https://aliahasan399.github.io/Frontend-Project-PulseGrid/>  
Repository: <https://github.com/Aliahasan399/Frontend-Project-PulseGrid>  
Case study: [docs/CASE_STUDY.md](CASE_STUDY.md)

> All market prices and infrastructure metrics in PulseGrid are simulated and generated in the browser.

---

## A. One-line description

A frontend-only real-time intelligence and observability workspace that processes simulated market and infrastructure streams in Web Workers without flooding React.

## B. Short description (50–80 words)

PulseGrid is a browser-native monitoring workspace for simulated financial markets and infrastructure telemetry. A Web Worker generates and aggregates events, publishing compact snapshots to a React 19 and TypeScript UI with incremental Canvas charts, a virtualised event explorer, alert rules, incident management, deterministic replay and a performance laboratory. It runs entirely client-side with no backend, account or API key.

## C. Full project description (150–250 words)

PulseGrid is a frontend-only real-time intelligence and observability platform that combines a simulated market terminal with synthetic infrastructure monitoring. It is built with React 19, strict TypeScript, Vite, Web Workers, typed-array ring buffers, ECharts, TradingView Lightweight Charts and TanStack Virtual.

The central engineering idea is separating processing frequency from rendering frequency. A dedicated Web Worker generates and aggregates up to a requested 100,000 events per second, then publishes one compact snapshot every 50–500 ms. The main thread consumes snapshots through an external store and `useSyncExternalStore`, so React never receives one update per event. Market candles update incrementally, event tables render only visible rows, and every buffer and history has a fixed retention limit.

The product includes a Command Center, Market Intelligence with a simulated portfolio, Infrastructure Observatory with coupled failure scenarios, a virtualised Stream Explorer, an alert rule engine with cooldowns and auto-incidents, incident management, deterministic 60-second replay and a Performance Laboratory comparing an optimised worker with a naive main-thread loop. State persists locally in IndexedDB and localStorage. It is verified with Vitest unit/integration tests, Playwright E2E tests across Chromium, Firefox and WebKit, axe-core accessibility scans, CI workflows and measured benchmark reports. All data is simulated; there is no backend, API key or real exchange feed.

## D. Technical highlights

- **Worker snapshot pipeline:** `stream.worker.ts` owns generation, validation, normalisation and aggregation; `StreamService` exposes snapshots to React via `useSyncExternalStore`.
- **Bounded memory:** `NumericRingBuffer` over `Float64Array`, `BoundedQueue` with drop-oldest/drop-newest policies, capped candles (140), service history (240), live aggregates (300), events (1,000–8,000) and benchmark history (40).
- **Honest overload counters:** requested, generated, received, processed, coalesced, dropped and aggregated updates are separate; requested rate is never reported as achieved.
- **Incremental Canvas charts:** Lightweight Charts 5 `series.update()` on a stable instance for candles/volume; tree-shaken ECharts 6 for analytical charts; ResizeObserver and proper disposal.
- **Virtualised tables:** `@tanstack/react-virtual` renders only visible rows in Stream Explorer and Replay events, with column visibility and resizing.
- **Domain logic under test:** deterministic seeded simulation engine, alert evaluator (gt/lt/eq/% change/sustained duration with cooldown), incident state machine, replay validation, CSV formula-injection protection, Zod-validated preferences.
- **Real benchmark lab:** optimised worker vs naive main thread; measures processing latency over amortised windows, publish→handler latency (paint excluded), rAF cadence approximation, long tasks and heap delta where supported.
- **Local-first persistence:** IndexedDB workspace/benchmark/imported replay storage, validated localStorage preferences, immediate workspace writes.
- **Production delivery:** GitHub Pages deployment with sub-path routing and SPA 404 fallback, CSP meta policy, GitHub Actions CI across three browser engines, axe-core scans, Dependabot.

## E. Résumé bullet points

- Built **PulseGrid**, a frontend-only real-time observability platform (React 19, strict TypeScript, Vite, Web Workers, ECharts, Lightweight Charts, TanStack Virtual) deployed on GitHub Pages with no backend or API keys.
- Designed a worker-based stream pipeline that aggregates synthetic telemetry before publishing compact snapshots; measured **~99,900 processed events/sec at 100,000 requested/sec** in headless Chrome 159 on an i5-12400 using the app's lightweight synthetic benchmark workload, with zero dropped events.
- Introduced bounded memory and overload controls: typed-array ring buffers, bounded queues with explicit drop policies, capped chart/history retention and separate dropped/coalesced/aggregated counters.
- Implemented incremental Canvas charting, virtualised event tables, an alert rule engine with cooldowns and sustained-duration conditions, incident workflows and deterministic replay with validated JSON import/export.
- Verified the application with **72 Vitest unit/integration tests**, **16 Playwright E2E scenarios passing on Chromium, Firefox, WebKit and Edge**, axe-core WCAG 2.1 A/AA scans and GitHub Actions CI.

*Context for every metric:* synthetic local workload, measured on the developer machine, not production traffic; see `docs/PERFORMANCE.md`.
