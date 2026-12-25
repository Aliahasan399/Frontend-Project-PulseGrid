# Architecture & Phase 0 Assessment

> Working notes captured during Phase 0. This file is expanded into the final architecture documentation set in Phase 8.

## Environment (verified)

| Item | Value |
| --- | --- |
| OS | Windows 11 Pro (10.0.26300) |
| CPU | Intel Core i5-12400, 6 cores / 12 threads |
| RAM | 15.6 GB |
| GPU | Intel UHD Graphics 730 |
| Shell | PowerShell 5.1 |
| Node.js | v26.5.0 |
| Package manager | pnpm 11.9.0 |
| Git | 2.55.0 |
| GitHub CLI | 2.106.1, authenticated as `Aliahasan399` |
| Browsers | Chrome 159.0.8154.108, Edge 159.0.4402.78 |
| Project directory | `F:\FrontendProject(PulseGrid  )` |
| GitHub repository | `Aliahasan399/Frontend-Project-PulseGrid` |

GitHub repository slugs cannot contain spaces, so the requested name "Frontend Project PulseGrid" was sanitized by GitHub to `Frontend-Project-PulseGrid`.

## Dependency decisions

- **React 19.3 + TypeScript 6.0** — TypeScript 7.1 is the npm latest tag, but `typescript-eslint` 8.77 declares support for TypeScript `<6.1.0`. TypeScript 6.0.3 is the newest compatible line.
- **Vite 8.4** with `@vitejs/plugin-react` 6.4.
- **ECharts 6.1** (tree-shaken core imports, canvas renderer) for analytical time-series, gauges, portfolio allocation, and comparison charts.
- **TradingView Lightweight Charts 5.4** for financial candlestick and price series. Both chart libraries earn their place: Lightweight Charts handles price/candle semantics and incremental `series.update()`, ECharts handles general analytical composition.
- **@tanstack/react-virtual 3.15** for the event table, service/event lists and replay event list.
- **Zod 4.6** for preferences, alert rules and imported file validation.
- **Self-hosted fonts** (`@fontsource-variable/manrope`, `@fontsource-variable/jetbrains-mono`) so the app does not depend on a font CDN and works offline.
- No global state library. The high-frequency path is an external store (`useSyncExternalStore`) fed by a Web Worker; workspace data uses focused React context providers. Adding Zustand/Redux would not solve the actual problem.

## Architecture constraints

1. Browser-only. No backend, auth, mandatory API keys or cloud services.
2. All market and infrastructure numbers are synthetic and labelled as such.
3. Requested event rate is never reported as achieved throughput.
4. Main thread never receives one React update per generated event. The worker aggregates and publishes snapshots at a configurable presentation interval (default 200 ms).
5. Individual events transferred to the UI are a bounded, representative sample. Counters describe generated/processed/coalesced/dropped events honestly.
6. Browser WebSocket has no transport-level backpressure; overflow handling is application-level only.
7. Storage is bounded: circular buffers, capped event retention, capped candle history, capped replay sessions, IndexedDB/localStorage retention controls.

## Key risks

| Risk | Mitigation |
| --- | --- |
| Main-thread jank at high event rates | Worker generation + typed-array processing; snapshots only; Performance Lab isolates stress workloads from the live dashboard |
| Chart re-render churn | Stable chart instances; incremental `series.update()`; bounded data windows |
| DOM blow-up in event explorer | Virtualized rows; bounded event ring; visible DOM count O(viewport) |
| Misleading benchmark numbers | Measure generated/received/processed separately; report percentiles from real samples; label approximations |
| Runaway benchmark memory | Separate benchmark worker; fixed queue capacities; naive mode capped at 2,000 events/s; stop control always terminates worker |
| IndexedDB failures (private mode, quota) | Every write wrapped; fallback/status surfaced; preferences remain in localStorage |

## Plan

Phases 1–8 follow the master brief: foundation → interface system → simulation → high-frequency worker pipeline → workspaces → performance lab → quality hardening → portfolio documentation. Each phase is committed and pushed to GitHub.
