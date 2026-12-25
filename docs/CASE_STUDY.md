# PulseGrid — Engineering Case Study

> A frontend-only real-time intelligence and observability platform built with React 19, strict TypeScript, Web Workers, typed-array buffers, incremental Canvas charts and virtualised tables. All market and infrastructure data is simulated. Live demo: <https://aliahasan399.github.io/Frontend-Project-PulseGrid/> · Source: <https://github.com/Aliahasan399/Frontend-Project-PulseGrid>

---

## 1. Executive overview

PulseGrid is a browser-native monitoring workspace that combines a simulated financial market terminal with synthetic infrastructure telemetry. It shows a compact set of live market quotes, service health metrics, a virtualised event stream, alert rules, incident records, deterministic replay and a measured performance laboratory — all running locally with no backend, account system, API key or external data provider.

**Target users:** frontend engineers evaluating real-time UI architecture; developers and SRE-type operators who want a monitoring workflow in a single local page; recruiters and hiring managers reviewing frontend systems engineering; and anyone learning how professional monitoring tools are structured.

**Problems addressed:**
- How to ingest and process high-frequency telemetry without flooding React with per-event updates.
- How to keep memory, DOM nodes and chart work bounded over long-running sessions.
- How to make streaming, alerting, incident handling and replay understandable and testable in a purely client-side app.
- How to measure and honestly report throughput, latency, frame cadence and overload behaviour on the user's own machine.

**Frontend-only nature:** Vite builds a static bundle. IndexedDB and localStorage persist local state; browser Web APIs (Workers, Canvas, Notification, WebSocket) do the rest. There is no server, no analytics and no mandatory network dependency.

**Primary engineering challenge:** designing a real-time processing pipeline where ingestion can be high while rendering stays readable, responsive and honest about what it actually measures.

---

## 2. Problem statement

High-frequency data dashboards break in predictable ways:

| Challenge | What goes wrong | PulseGrid response |
| --- | --- | --- |
| Excessive state updates | One `setState` per event floods React reconciliation and the scheduler | Worker aggregates; main thread receives one compact snapshot per publication interval |
| Main-thread blocking | Parsing, validation and aggregation compete with input and paint | Generation, validation and aggregation run in a Web Worker |
| React rendering pressure | Large component trees re-render for irrelevant data | External store (`useSyncExternalStore`) plus focused contexts; components subscribe to snapshots, not events |
| Large DOM trees | Thousands of table rows cause layout and memory costs | Virtualised tables render only visible rows plus small overscan |
| Memory growth | Event logs and chart histories grow without bound | Fixed-capacity ring buffers, retention caps, priority sample queues with drop accounting |
| Chart update costs | Rebuilding datasets and chart instances on every tick | Stable ECharts instances; Lightweight Charts uses `series.update()` |
| Data retention | Users need recent context without storing everything | Configurable 1,000–8,000 event buffer; capped service history, candles and benchmark samples |
| Browser limitations | No transport-level WebSocket backpressure; noisy/quantised timers; non-standard memory APIs | Bounded application queue, explicit dropped counters, honest methodology notes, “Unavailable” memory reporting outside Chromium |

A serious dashboard also needs *honest measurement*: requested event rate is an input, generated events are a worker counter, delivered events are a bounded sample, processed events were folded into aggregates, and “event-to-display” is not a screen-presentation timestamp. PulseGrid keeps these separate.

---

## 3. Product architecture

```mermaid
flowchart TB
  subgraph Browser["Static browser bundle — no backend"]
    subgraph UI["React 19 UI (route-level lazy chunks)"]
      Shell["AppShell · Sidebar · Topbar · CommandPalette · Notifications"]
      Pages["Command Center · Markets · Infrastructure · Stream · Alerts · Incidents · Replay · Performance Lab · Settings · Engineering"]
      Viz["ECharts 6 Canvas · Lightweight Charts 5 · TanStack Virtual"]
    end

    subgraph Stores["State and services"]
      Pref["PreferencesProvider → localStorage (Zod validated)"]
      StreamSvc["StreamService → useSyncExternalStore"]
      Workspace["WorkspaceProvider → AlertEvaluator · incidents · notifications"]
      ReplaySvc["replayService (deterministic frames, validation)"]
      ExportSvc["exporters (CSV formula guard) · download helpers"]
      External["ExternalStreamClient (optional WebSocket)"]
    end

    subgraph Workers["Web Workers"]
      SW["stream.worker.ts — 20 ms ticks, 50–500 ms snapshots"]
      BW["benchmark.worker.ts — 8 ms ticks, 1,024-event latency windows"]
    end

    subgraph Storage["Browser storage"]
      LS[("localStorage: pulsegrid.preferences.v1")]
      IDB[("IndexedDB pulsegrid-local / kv")]
    end
  end

  UI --> Stores
  Stores --> Workers
  Workspace --> IDB
  Pref --> LS
  ReplaySvc --> IDB
  External --> StreamSvc
  SW --> StreamSvc
  BW --> Stores
```

**Key modules**

| Area | Files | Responsibility |
| --- | --- | --- |
| Domain model & catalogue | `src/domain/types.ts`, `catalog.ts` | Instruments, services, scenarios, alert/incident/replay/benchmark contracts |
| Simulation engine | `src/domain/simulation/engine.ts`, `scenarios.ts`, `history.ts` | Deterministic seeded market/infrastructure model, scenario curves, 24 h seeded aggregate baseline |
| Buffers | `src/domain/buffers/ringBuffer.ts` | `NumericRingBuffer` (Float64Array), `BoundedQueue` with overflow policy |
| Alerts & incidents | `src/domain/alerts/*`, `src/domain/incidents/lifecycle.ts` | Metric readers, rule evaluator, valid incident transitions |
| Workers | `src/workers/stream.worker.ts`, `benchmark.worker.ts` | Live pipeline, benchmark measurement |
| Stream services | `src/services/stream/streamService.ts`, `externalClient.ts` | Worker lifecycle, bounded history, optional WebSocket normalisation/retry/queue |
| Replay | `src/services/replay/replayService.ts` | 300-frame recordings, validation, export/import |
| Storage & exports | `src/services/storage/*`, `src/services/export/exporters.ts` | Preferences, IndexedDB, workspace, benchmark history, CSV/JSON builders |
| UI | `src/components/*`, `src/features/*`, `src/styles/*` | Design tokens, primitives, native-dialog overlays, 10 feature workspaces |
| Tests | `tests/unit`, `tests/integration`, `tests/e2e` | Vitest, Testing Library, Playwright (Chromium/Firefox/WebKit), axe-core |

---

## 4. Real-time data pipeline

```mermaid
sequenceDiagram
  participant W as stream.worker
  participant E as SimulationEngine
  participant S as StreamService (main)
  participant R as React subscribers
  participant A as WorkspaceProvider (alert engine)
  participant V as Charts / tables

  Note over W,E: start(seed, requestedRate, scenario, uiIntervalMs, sampleLimit)
  E-->>S: seed (12 instruments, 7 services, 90 candle bars each)
  loop every 20 ms tick
    W->>E: step(dt) — scenario progress, services, candles, shock drift
    W->>E: generateEvents(floor(credit)) — credit capped at 250 ms of work
  end
  loop every publication interval (default 200 ms)
    W->>E: drainSamples(sampleLimit) + buildFrame()
    W->>S: snapshot (rates, counters, frame, sampled events)
    S->>S: merge candles ≤140, service history ≤240, live history ≤300, trim events
    S-->>R: notify once
    R->>V: incremental chart updates / virtualised rows
    S-->>A: subscriber callback (deduped by snapshot seq)
    A->>A: evaluate enabled rules at snapshot.timestamp
    A-->>S: optional alert.triggered event injected into retained events
  end
```

1. **Event generation** — the seeded engine (`Mulberry32` + Box–Muller) mixes market ticks (38%), infrastructure gauges (34%), gateway request outcomes (24%), service health status (1.8%) and scheduler checkpoints (2.2%). Service metrics derive from shared scenario effects: traffic raises CPU, CPU raises latency, load and latency raise queue depth, error multipliers follow load and scenario.
2. **Validation / normalisation** — internal events are typed; optional external WebSocket frames pass `parseExternalEvent` (required entity and valid severity, known enums, bounded strings, ≤20 primitive payload fields, seconds/ISO/ms timestamps). Invalid frames are counted and ignored.
3. **Aggregation & sampling** — warn/error/critical events enter a priority buffer (3× sample limit, oldest evicted and counted dropped); ordinary events are sampled probabilistically so each snapshot carries roughly 18–20 useful rows. Per-snapshot frame includes 12 quotes, current candles, 7 service snapshots, weighted aggregates and sampled events.
4. **Worker communication** — plain structured-clone messages (`seed`, `snapshot`, `error`); no `SharedArrayBuffer` requirement, compatible with ordinary static hosting.
5. **Buffers & retention** — UI event buffer configurable (1,000–8,000, default 5,000); candles 140 bars; service history 240; live aggregate history 300; sample staging buffers fixed.
6. **React subscription** — `StreamService` is an external store; `useSyncExternalStore` notifies subscribers only when a snapshot lands. Alert evaluation is deduplicated by snapshot `seq`.
7. **Rendering** — ECharts option updates and Lightweight Charts `series.update()`; TanStack Virtual rows; Canvas only.

---

## 5. Performance decisions

| Decision | Why it helps | Trade-off |
| --- | --- | --- |
| Web Workers for generation/validation/aggregation | Keeps expensive work off the main thread; main thread handles input and paint | Message copies, lifecycle management, worker error/restart path |
| Typed-array ring buffer (`Float64Array`) | Fixed memory, no per-sample objects, O(1) push, running sum | Fixed capacity; percentile sorts a copy |
| Bounded queues with explicit policy | Memory ceiling; drop-oldest for external events, oldest eviction for priority sample overflow | Some events can be dropped and must be surfaced as counters |
| Snapshot batching (50–500 ms) | One React update per interval instead of one per event | Main-thread views are at snapshot cadence, not per-event |
| Virtualisation (`@tanstack/react-virtual`) | O(viewport) DOM rows regardless of retained count | Rows need fixed/estimated height; sticky header alignment to maintain |
| Incremental charts | Lightweight Charts `series.update()`; ECharts stable instance + `setOption` | Charts are visual; numeric summaries and labels provide alternatives |
| Separate benchmark worker | Stress workload is isolated from live simulation and can be terminated independently | Duplicate measurement code paths; documented methodology |
| Bounded retention everywhere | Memory is a design property; no unbounded logs | History older than caps is unavailable |

---

## 6. State architecture

- **`StreamService` + `useSyncExternalStore`** — the live stream store: worker lifecycle, snapshot, retained events, bounded candle/service/live history, external WebSocket state. One stable instance per provider; `subscribe`/`getSnapshot` are stable references.
- **React contexts** — `PreferencesProvider` (validated localStorage preferences, applies `data-theme`, `data-accent`, `data-density` on `<html>`), `ToastProvider` (max four toasts, polite live region), `WorkspaceProvider` (rules, alerts, incidents, notifications; evaluates alerts per snapshot; persists immediately to IndexedDB), `UIProvider` (command palette, product tour, global `Ctrl/Cmd+K` and `/` shortcut).
- **UI state** — local component state for filters, sort, column visibility, dialog/drawer open state, replay virtual clock.
- **Worker messages** — discriminated unions in `domain/types.ts`; invalid external data is rejected at boundaries.
- **Browser storage** — `localStorage` only for preferences (`pulsegrid.preferences.v1`); IndexedDB `pulsegrid-local` → `kv` for workspace, benchmark history and imported replays.

**Why no large global state library?** The hard part of PulseGrid is scheduling, buffering and ownership of high-frequency data — a store library does not solve that. The architecture needed a dedicated external store for snapshots plus a few focused React contexts for lower-frequency concerns. Zustand/Redux would add a dependency without replacing the worker pipeline; RxJS was unnecessary for two simple worker sources. `WorkspaceProvider` keeps a ref-backed `commit` so rapid alert/incident mutations never read stale React state.

---

## 7. Data visualisation

| Library | Used for | Why |
| --- | --- | --- |
| **TradingView Lightweight Charts 5.4** | Market candlestick/line chart + volume histogram | Purpose-built OHLC semantics, built-in price/time scales and crosshair, incremental `series.update()` on a stable instance |
| **Apache ECharts 6.1** (tree-shaken core, Canvas renderer) | Dashboard pulse, network bars, resource/latency charts, portfolio allocation, comparison lines, replay aggregates, benchmark charts | General analytical composition (multi-axis, legends, tooltips, pie) with stable instances and resize observation |

Trade-offs: two chart APIs and two bundle chunks (ECharts shared chunk ~549 kB minified / 186 kB gzip; Markets chunk ~195 kB). Both use Canvas so chart work does not create DOM nodes per datum. Theme changes recreate the market chart instance through a React key; ordinary stream snapshots only call `series.update()`. Chart containers expose `role="img"` labels and adjacent numeric summaries; charts are not keyboard-navigable data tables.

---

## 8. Performance benchmark

All results are measured by the app's own benchmark worker in the user's browser, not pre-filled. Script: `pnpm benchmark` (`scripts/run-benchmark.mjs`). Raw evidence: [historical v1 run](benchmark-results.json) and [post-rename v2 run](evidence/benchmark-v2/benchmark-results.json). Method: [PERFORMANCE.md](PERFORMANCE.md).

**Environment (v2):** Chrome 159.0.8154.113 headless via Playwright `channel: chrome`, Windows 11 (10.0.26300), Intel Core i5-12400 (12 logical CPUs), 15.6 GB RAM. Measured 2026-12-25T10:55:24Z against the production preview while the live synthetic stream was active in the same origin.

### Optimized worker — v2 run

| Requested | Duration | Generated/s | Received/s | Processed/s | Aggregated/s | Dropped | Avg proc. µs | P95 µs | P99 µs | Publish→handler avg / P95 ms | rAF cadence avg/min fps | Heap Δ MB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: |
| 1,000/s | 5 s | 999 | 999 | 999 | 9.6 | 0 | 0.461 | 1.905 | 2.962 | 0.115 / 0.395 | 75.8 / 75.0 | +10.19 |
| 10,000/s | 5 s | 9,986 | 9,986 | 9,986 | 9.6 | 0 | 0.070 | 0.255 | 0.337 | 0.071 / 0.530 | 75.4 / 75.0 | +9.82 |
| 50,000/s | 5 s | 49,922 | 49,922 | 49,922 | 9.4 | 0 | 0.020 | 0.096 | 0.250 | 0.155 / 0.910 | 75.2 / 75.0 | −3.69 |
| 100,000/s | 5 s | 99,858 | 99,858 | 99,858 | 9.6 | 0 | 0.012 | 0.066 | 0.125 | 0.079 / 0.465 | 75.2 / 75.0 | +9.79 |
| 100,000/s | 10 s | 99,926 | 99,926 | 99,926 | 9.6 | 0 | 0.012 | 0.065 | 0.126 | 0.058 / 0.100 | 75.1 / 75.0 | +7.35 |

### Naive main thread — v2 run

| Requested | Duration | Processed/s | Dropped | Avg proc. µs | P50 µs | P95 µs | P99 µs | Proxy avg / P95 ms | Buffer peak |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| 1,000/s | 5 s | 999 | 0 | 1.742 | 1.770 | 4.261 | 4.910 | 0.002 / 0.004 | 30.47% |
| 2,000/s | 5 s | 1,997 | 0 | 1.182 | 1.333 | 1.817 | 2.218 | 0.001 / 0.002 | 60.96% |

### Definitions

- **Requested rate** — generator target input; not a result.
- **Generated / received / processed** — worker counters per actual elapsed time. Received = admitted into bounded inbox; processed = validated and folded into aggregates/ring buffers.
- **Coalesced events** — processed events minus aggregate snapshots emitted to the main thread (for 100k × 5 s: 499,242).
- **Dropped events** — backlog shed beyond 250 ms credit, inbox overflow, or priority-sample eviction.
- **Processing µs** — `performance.now()` tick processing time amortised over 1,024-event windows (256 in naive mode). Chrome clamps `performance.now()` near 100 µs, so P50 reads 0.000 µs at several rates; averages/P95/P99 are more informative. Early windows include JIT warm-up.
- **Publish→handler latency** — worker snapshot publication epoch (`performance.timeOrigin + performance.now()`) to the main-thread message handler (`performance.timeOrigin + performance.now()`). It excludes rendering and paint and is **not** a screen-presentation measurement. Naive mode reports a processing-time proxy instead.
- **rAF callback cadence** — count of `requestAnimationFrame` callbacks ÷ elapsed, minimum over 500 ms windows. It is not paint duration. Headless Chromium emits rAF callbacks at its own ~75 Hz cadence even on `about:blank` ([cadence audit](evidence/raf-cadence-audit.json): Chrome 72.6 fps, Edge 72.6, Firefox 71.8, WebKit 62.1 on blank; 75/75/75/28.4 on `/performance`), so ~75 fps in the benchmark says little about user-visible smoothness.
- **Heap delta** — Chromium-only non-standard `performance.memory` estimate; noisy, GC-dependent, sometimes negative; other browsers report “Unavailable”.

### Limitations

The synthetic workload is deliberately lightweight (xorshift values → typed inbox → validation/normalisation → ring buffer and window writes), so 100,000 requested/sec was achieved on this machine (99.86% at 5 s, 99.93% at 10 s). Do not generalise to real payload parsing, network transports or slower hardware. Historical v1 results (`docs/benchmark-results.json`) were collected before the latency field rename and remain preserved; v2 is a separate run, not a rewrite of v1. Both were measured with the live synthetic stream running in the background.

---

## 9. Testing and quality

Verified on the final tree and in GitHub Actions (`.github/workflows/ci.yml`, runs on pull requests and pushes to `main`):

| Layer | Tool / command | Result |
| --- | --- | --- |
| TypeScript strict | `pnpm typecheck` | Pass |
| ESLint flat config | `pnpm lint` | 0 errors / 0 warnings |
| Unit + integration | `pnpm test` (Vitest 5, Testing Library, jsdom, fake-indexeddb) | **9 files, 72 tests passed** |
| Production build | `pnpm build` | Pass; route chunks, worker chunks, fonts, CSP meta, 404 fallback emitted |
| E2E Chromium | `pnpm exec playwright test --project=chromium` | **16 passed** (installed Chrome 159; CI uses bundled Chromium) |
| E2E Firefox | `pnpm exec playwright test --project=firefox` | **16 passed** (Playwright Firefox 162.0.1) |
| E2E WebKit | `pnpm exec playwright test --project=webkit` | **16 passed** (Playwright WebKit 27.2; not native Safari) |
| E2E Edge | `pnpm test:e2e:edge` (channel msedge) | **16 passed** locally on Edge 159 |
| Accessibility | axe-core WCAG 2.1 A/AA inside E2E | 0 serious/critical on 10 routes dark, 3 light, in Chromium, Firefox, WebKit, Edge |
| Responsive | 390×844 and 768×1024 overflow assertions in E2E | Pass on all browsers |
| Public deployment | `node scripts/verify-deployment.mjs` | 40 checks passed against GitHub Pages |
| Security audit | `pnpm audit --json`, `gitleaks detect` | 0 known vulnerabilities; 0 secret findings |
| Lighthouse | `node scripts/run-lighthouse.mjs` | Recorded in [LIGHTHOUSE_REPORT.md](LIGHTHOUSE_REPORT.md) |

**Test coverage highlights:** ring buffer wrap/average/percentiles/reset; bounded queue policies; deterministic engine replay equality and scenario coupling; alert operators/cooldown/sustained/% change and default rule behaviour; incident lifecycle; CSV formula-injection neutralisation; preference/import validation; WebSocket URL and event normalisation; replay determinism, export/import validation; IndexedDB round-trip; provider integration tests; E2E alert→incident→reload persistence, stream virtualisation/search/export/WebSocket validation, replay transport/scrub/export-import, benchmark runs/export/history, theme persistence, command palette, mobile nav.

Defects found during verification and fixed: workspace persistence debounce race; duplicate auto-incidents after cooldown; replay chunk missing shared stats CSS; unread-dot ARIA label; label/name mismatches; replay scroll region not focusable; light-theme contrast tokens; worker/window `performance.now()` zero mismatch in latency; chunk-timing quantisation; portfolio modal init race; page-entry opacity affecting contrast; missing 2,000/s naive option.

---

## 10. Engineering challenges and solutions

### 10.1 React state per event vs snapshot scheduling
- **Challenge:** at 10k–100k events/sec, per-event React updates would block the main thread.
- **Why it mattered:** responsiveness is the product’s core claim.
- **Alternatives:** main-thread RxJS pipeline; React batching alone; external store without worker.
- **Chosen solution:** worker aggregates and publishes snapshots; `StreamService` notifies via `useSyncExternalStore`; alert evaluation deduped by snapshot `seq`.
- **Trade-offs:** main thread sees snapshots at 50–500 ms cadence; delivered rows are samples.
- **Verified by:** benchmark runs, Stream Explorer virtualisation test, E2E live status.

### 10.2 Honest latency and frame measurement
- **Challenge:** initial latency was computed as worker `performance.now()` minus window `performance.now()`; different zero points produced seconds-long nonsense. Later, cumulative chunk timestamps and timer quantisation produced noisy per-event values.
- **Alternatives:** leave as an estimate (rejected); claim paint latency (not measured).
- **Chosen solution:** shared epoch (`performance.timeOrigin + performance.now()`), label as **publish→handler latency** and explicitly exclude paint; amortise processing over 1,024-event windows; add rAF cadence audit showing headless ~75 Hz is an environment cadence.
- **Trade-offs:** not a screen-presentation metric; naive mode uses a proxy.
- **Verified by:** unit/type tests, re-run benchmark v2, `scripts/audit-raf-cadence.mjs` JSON.

### 10.3 IndexedDB persistence ordering
- **Challenge:** debounced workspace writes could land after a reload, restoring a stale incident status; CI also exposed a test that reloaded before the async write completed.
- **Chosen solution:** persist every workspace mutation immediately (IndexedDB orders same-store transactions); E2E waits for the persisted record before reloading.
- **Trade-offs:** small async write per alert/incident action; storage failure banner when unavailable.
- **Verified by:** E2E incident resolution + reload in four browsers, CI green.

### 10.4 Cross-browser differences
- **Challenge:** WebKit/Safari excludes links from default Tab order (skip link), and a portfolio modal test raced a `useEffect` that initialised form values after opening.
- **Chosen solution:** initialise modal form synchronously in the click handler; page entry animation animates only transform (no opacity) so axe contrast is stable at first paint; skip-link test focuses explicitly in WebKit while still verifying activation.
- **Trade-offs:** WebKit keyboard test differs from Chromium/Firefox; documented as Safari platform behaviour.
- **Verified by:** 16/16 tests in Chromium, Firefox, WebKit, Edge locally.

### 10.5 GitHub Pages sub-path routing and CSP
- **Challenge:** GitHub Pages serves project sites under `/Frontend-Project-PulseGrid/`, returns HTTP 404 for deep links, and cannot set custom response headers. The CSP must allow ECharts/Canvas, inline styles (required by chart libraries), self-hosted fonts and optional `ws:`/`wss:` without `unsafe-eval`.
- **Alternatives:** hash routing (rejected; changes URLs); Netlify/Vercel (no existing authorized account); inline theme script with `'unsafe-inline'` (rejected).
- **Chosen solution:** Vite base only for deploy builds, `BrowserRouter` basename derived from `BASE_URL`, `404.html` fallback copy of `index.html`, external `theme-init.js`, CSP meta policy (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; worker-src 'self' blob:; …`), `.nojekyll`.
- **Trade-offs:** deep links return HTTP 404 then boot the SPA; inline style allowance remains; no response-level security headers (HSTS is supplied by GitHub Pages).
- **Verified by:** local sub-path build test and 40-check public deployment script.

### 10.6 Benchmark worker isolation and backpressure
- **Challenge:** stress testing must not freeze the UI or grow memory; browser WebSockets provide no transport backpressure.
- **Chosen solution:** separate `benchmark.worker.ts` terminated after each run; 250 ms backlog cap sheds excess to `dropped`; bounded typed inbox; external WebSocket uses 2,000-event drop-oldest queue flushed every 100 ms with dropped/invalid counters.
- **Trade-offs:** dropped events under overload are visible data loss, not silent; transport sender is not slowed.
- **Verified by:** unit tests for queue policies and drop accounting; benchmark v2 dropped counters; external client tests.

---

## 11. Limitations

- **Synthetic data only.** Prices, issuers, services, scenarios, historical baseline and incidents are fictional and generated locally.
- **Optional WebSocket is not verified against a live relay.** Protocol, validation, retry UI and URL checks are tested; no real third-party endpoint was connected. Browser WebSocket has no transport backpressure; application queue only.
- **Memory measurement limitations.** Heap delta relies on Chromium-only `performance.memory`, is noisy and unavailable elsewhere. No multi-hour soak test.
- **Tested browser coverage.** Chromium/Chrome 159, Edge 159, Playwright Firefox 162, Playwright WebKit 27.2 on Windows 11 headless. Playwright WebKit is not native Safari; no macOS/iOS Safari, no real mobile device, no screen reader (NVDA/JAWS/VoiceOver) session.
- **Frontend-only architecture.** No sync across devices; clearing site data deletes local state. Incident “acknowledge” is assign-to-me plus a note; alert cadence follows snapshot cadence.
- **Charts** are visual Canvas with labelled summaries, not keyboard-navigable data tables.
- **Lighthouse** was run in dev mode with synthetic ingestion paused for cold-load cost; throttled mobile LCP is distorted by dev module waterfall, desktop scores are realistic. Production preview differs from GitHub Pages headers (no response CSP on Pages).
- **No `pnpm audit` in CI**; manual audit recorded zero advisories at time of writing. GitHub Pages deep links return HTTP 404 (SPA fallback boots correctly).

Full detail: [LIMITATIONS.md](LIMITATIONS.md), [ACCESSIBILITY.md](ACCESSIBILITY.md), [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

---

## 12. Future improvements

**Important next steps**
- Host behind a provider that supports response security headers (Cloudflare Pages `_headers` or equivalent) to enforce CSP at the HTTP layer and drop `unsafe-inline` for styles where chart libraries allow.
- Add a benchmark smoke job in CI that asserts counters are finite and non-negative without thresholding throughput; run long soak tests to document memory plateau.
- Add real Safari/iOS device checks and an NVDA/VoiceOver pass.

**Optional enhancements**
- Event Timing API to measure input-to-paint latency separately from publish→handler.
- Defer ECharts load for below-the-fold comparison/portfolio charts; evaluate smaller analytical library.
- PWA shell with update prompt; optional external WebSocket relay sample outside this repo.

**Outside frontend-only scope**
- Real market/infrastructure ingestion, server-side aggregation, auth, multi-device sync, alert notification delivery to teams.

---

## 13. Conclusion

PulseGrid demonstrates practical frontend systems engineering: a worker-owned high-frequency pipeline with bounded buffers, snapshot-based React subscriptions, incremental Canvas charting, virtualised tables, alert and incident state machines, deterministic replay, validated local persistence and a self-measuring benchmark with clearly separated and labelled metrics. The work shows where the trade-offs are — sampling versus completeness, snapshot cadence versus per-event fidelity, synthetic throughput versus real telemetry, and honest measurement versus attractive numbers. It is a defensible portfolio project because every claim above has an artifact in the repository: source, tests, CI runs, public deployment evidence and benchmark reports.
