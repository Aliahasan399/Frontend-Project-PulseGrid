# PulseGrid — Real-Time Intelligence & Observability

**Browser-native market intelligence and infrastructure observability, built frontend-only with React, TypeScript, Web Workers, typed-array buffers, Canvas charts and virtualised tables.**

> **All market prices, service metrics, alerts and incidents are simulated locally.** PulseGrid has no backend, no account system, no API keys and no mandatory network connection.

**Live demo:** <https://aliahasan399.github.io/Frontend-Project-PulseGrid/>  
**Case study:** [docs/CASE_STUDY.md](docs/CASE_STUDY.md) · **Portfolio profile:** [docs/PORTFOLIO_PROFILE.md](docs/PORTFOLIO_PROFILE.md) · **Interview pack:** [demo](docs/INTERVIEW_DEMO_SCRIPT.md) · [Q&A](docs/INTERVIEW_QA.md) · [revision sheet](docs/INTERVIEW_QUICK_REVISION.md)

[![Deploy PulseGrid](https://github.com/Aliahasan399/Frontend-Project-PulseGrid/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/Aliahasan399/Frontend-Project-PulseGrid/actions/workflows/deploy-pages.yml) [![CI](https://github.com/Aliahasan399/Frontend-Project-PulseGrid/actions/workflows/ci.yml/badge.svg)](https://github.com/Aliahasan399/Frontend-Project-PulseGrid/actions/workflows/ci.yml)

- **Local preview:** `pnpm install && pnpm build && pnpm preview` → <http://localhost:4173>
- **Repository:** <https://github.com/Aliahasan399/Frontend-Project-PulseGrid>
- **Local project directory:** `F:\FrontendProject(PulseGrid  )`
- **Product tour inside the app:** sidebar **Product tour** or `Ctrl+K` → *Open product tour*

GitHub sanitised the requested repository name “Frontend Project PulseGrid” to the URL-safe slug `Frontend-Project-PulseGrid`.

![PulseGrid Command Center](docs/screenshots/01-command-center.png)

---

## 1. What PulseGrid is

PulseGrid is a serious monitoring workspace for a synthetic financial market and service mesh. It demonstrates the parts of real-time frontend engineering that are easy to talk about and hard to do well:

| Concern | PulseGrid implementation |
| --- | --- |
| 100k events/sec ingestion target | Separate worker loop with typed-array inbox, ring buffers and measured counters (up to 100k requested) |
| Main-thread responsiveness | One compact snapshot per publication interval (50–500 ms); never one React update per event |
| Bounded memory | Fixed-capacity circular buffers, capped event retention, capped histories, capped history lists |
| Backpressure honesty | Requested vs generated vs received vs processed vs aggregated vs dropped counters are separate |
| Financial charts | TradingView Lightweight Charts 5, incremental `series.update()` for candles, line and volume |
| Analytical charts | Apache ECharts 6 with Canvas renderer, tree-shaken core imports and stable instances |
| Large tables | `@tanstack/react-virtual`; only visible event rows exist in the DOM |
| Local-first persistence | `localStorage` for preferences; IndexedDB for alerts, incidents, notifications, benchmarks and imported replays |
| Alerting | Snapshot-based rule engine with sustained-duration timers, %-change windows, cooldowns and auto-incidents |
| Session replay | Deterministic 60-second recordings at 5 fps, scrubber, speed control, import/export, no generation during playback |
| Optional external source | User-supplied WebSocket with URL validation, message normalisation, bounded queue, retry/backoff and disconnect |
| Accessibility | Semantic landmarks, native dialogs, keyboard command palette, skip link, focus-visible states, WCAG 2.1 AA axe scans |
| Security | No unsafe HTML/eval, validated imports, CSV formula-injection protection, no stored credentials |

Everything is labelled where it is rendered: **SIMULATED MARKET DATA — NOT A LIVE EXCHANGE FEED**, **Simulated telemetry**, **REPLAY MODE**, **Measured in this browser**.

---

## 2. Screenshots

Screenshots were captured from the running production build (`pnpm preview`) with Playwright driving installed Chrome 159. No screenshot is a generated mockup.

| Workspace | Preview |
| --- | --- |
| Command Center | ![Command Center](docs/screenshots/01-command-center.png) |
| Market Intelligence | ![Market Intelligence](docs/screenshots/02-market-intelligence.png) |
| Infrastructure Observatory | ![Infrastructure Observatory](docs/screenshots/03-infrastructure-observatory.png) |
| Service detail (Payments API) | ![Service detail](docs/screenshots/04-service-detail.png) |
| Stream Explorer | ![Stream Explorer](docs/screenshots/05-stream-explorer.png) |
| Alert Center | ![Alert Center](docs/screenshots/06-alert-center.png) |
| Incident Management | ![Incident Management](docs/screenshots/07-incident-management.png) |
| Session Replay | ![Session Replay](docs/screenshots/08-session-replay.png) |
| Performance Laboratory | ![Performance Laboratory](docs/screenshots/09-performance-laboratory.png) |
| Engineering Showcase | ![Engineering Showcase](docs/screenshots/10-engineering-showcase.png) |
| Settings | ![Settings](docs/screenshots/11-settings.png) |
| Light theme | ![Light Command Center](docs/screenshots/12-light-command-center.png) |
| Mobile layout | ![Mobile Command Center](docs/screenshots/13-mobile-command-center.png) |

Additional captures: `01b-command-center-traffic-spike.png`, `12b-light-market-intelligence.png`, `14-mobile-market-intelligence.png`, `15-mobile-more-drawer.png`.

---

## 3. Main features

### Command Center
- Six KPI cards: monitored instruments, active services, processed stream throughput, system health score, active alerts, open incidents.
- Scenario briefing strip with the active scenario, phase label, coupled symptom chips and cycle progress.
- System pulse chart: 24 h seeded one-minute synthetic baseline with live overlay; switch between market index, throughput, P95 latency and error rate; ranges 15m / 1H / 6H / 24H.
- Service health list, market movers, network ingress/egress, priority event sample and live activity timeline.
- Working Refresh, Pause/Resume, scenario selector, time-range selector and dashboard Customize drawer (visibility + order, persisted).
- First-visit product tour banner (dismissible and re-openable from sidebar or palette).

### Market Intelligence
- Persistent simulated-data warning banner and market summary strip.
- Searchable instrument list with All / Watchlist filters; star toggles add/remove and persist.
- 15-second synthetic candidates seeded 90 bars back; chart types Candles / Line, bars 40 / 70 / All; incremental updates with volume histogram.
- Instrument detail: price, daily change, OHLC summary, bid/ask, volume, day range, sparkline, description.
- Compare up to three instruments on a normalised % performance chart.
- Price-alert shortcut opens Alert Center with scope, target and metric prefilled.
- Simulated portfolio: add/edit/remove positions, quantity, average purchase price, live market value, unrealised P/L and allocation donut chart. No orders are routed.

### Infrastructure Observatory
- Scenario lab: Normal, Traffic Spike, Memory Pressure, Latency Surge, Service Failure, Error Increase, Volatility, Price Shock.
- Seven simulated services with derived metrics: CPU, memory, disk, RPS, throughput, P50/P95/P99, error/success/availability, active connections, queue depth, network in/out.
- Fleet resource, latency and error charts plus a full horizontal-scroll telemetry table.
- Service detail route `/infrastructure/:serviceId`: latency percentile chart, traffic/error chart, resource envelope with endpoint chips, recent sampled logs, alert rules and related incidents.

### Stream Explorer
- Virtualised retained-event table with resizable columns and column visibility menu.
- Search, severity/source/type/time filters, sorting, live pause/resume, follow-latest and jump-to-latest.
- Event detail drawer with structured fields and raw JSON inspection; copy JSON / copy ID.
- Row selection and filtered or selected export to CSV/JSON.
- Saved filters persisted in preferences; clear retained history with confirmation.
- Separate counters for retained vs filtered, generated/s, processed/s, delivered/s, coalesced, dropped and buffer utilisation.
- Optional external WebSocket mode with protocol documentation, validation, invalid-message counter, app-level queue drops and reconnect controls.

### Alert Center
- Alert inbox with Active / Acknowledged / Dismissed / All tabs, acknowledge/dismiss/source/incident actions.
- Six starter rules covering fleet CPU, Payments P95 latency, Payments availability, error budget, memory pressure and NOVA sell-off.
- Rule editor for all nine metrics and five operators: greater than, less than, equal to, changes by % in window, remains above for duration. Scope: instrument, service or global. Cooldown, sustained duration, evaluation window, auto-incident and enabled flags.
- Snapshot-based evaluation: `gtForDuration` keeps a per-rule timer; `changePct` compares against the oldest sample inside the window; cooldown suppresses repeat triggers; auto-incident skips duplicate open/recent incidents for the same rule.
- Browser desktop notifications are requested **only** when the user turns the toggle on. In-app notifications are always recorded.

### Incident Management
- Open / Resolved / All tabs, detailed status filter, severity filter and search.
- Seeded historical synthetic incidents plus auto-incidents from high/critical alert rules.
- Side drawer: linked alert, linked service/instrument, owner selector (simulated on-call personas), Acknowledge & assign to me, valid lifecycle transitions, resolve/reopen, investigation notes and timestamped timeline.
- Manual incident creation modal; all changes persist in IndexedDB immediately.

### Session Replay
- Eight deterministic 60-second recorded scenarios at 200 ms frames (300 frames each): normal, traffic spike, memory pressure, latency surge, service failure, error increase, market volatility and NOVA price shock.
- Play, pause, restart, 5-second skip, speed 0.5×/1×/2×/4×, timeline scrubber, frame/phase readout and recorded counters.
- Replay charts, service snapshot, virtualised retained events up to the playback cursor.
- Export compact replay JSON, import/validate compatible replay JSON (12 MB cap, 1,200 frame cap, 50k event cap), persisted in IndexedDB.

### Performance Laboratory
- Optimised worker strategy and naive main-thread strategy (capped at 2,000 events/sec for safety).
- Target rates 100 to 100,000 events/sec, durations 5/10/15/30 s, publication 50/100/200/500 ms, inbox capacity 4,096/16,384/65,536.
- Displays requested rate, generated/received/processed/aggregated rates, coalesced/dropped events, buffer utilisation/peak, processing avg/P50/P95/P99, publish?handler latency avg/P95 (paint excluded), rAF callback cadence, long tasks and heap delta where available.
- Measured throughput/latency charts from the recorded samples, methodology notes, persisted history (max 40 runs), JSON/CSV export and saved-run inspection.

### Workspace and global tools
- Command palette (`Ctrl+K` / `Cmd+K` or `/`) with navigation commands, stream controls, theme switching, search scopes, instruments, services, alerts, incidents and retained events. Keyboard navigation, `>` command-only mode, Escape, focus handling.
- Global topbar search, stream status + pause/resume, notification center with filters/unread count/mark all read/clear read.
- Settings: theme dark/light/system, five accents, density, sidebar collapse, default landing page, default time range, chart animations/grid, stream rate, UI publication interval, event buffer size, default scenario, notification readout, preferences export/import with validation + confirmation, reset preferences, reset workspace.
- Engineering Showcase: request-path diagram, six engineering decisions, naive vs optimised comparison, latest local benchmark summary and measurement methodology.

---

## 4. Technology stack

Verified from the installed lockfile and running environment on 2026-12-25.

| Layer | Choice | Version | Why |
| --- | --- | --- | --- |
| UI | React + React DOM | 19.3.1 | Stable concurrent rendering, `useSyncExternalStore` for the stream store |
| Language | TypeScript | 6.0.3 | Newest line supported by `typescript-eslint` 8.77 (`<6.1.0`). TypeScript 7.1 is latest on npm but incompatible with the lint stack |
| Build | Vite + `@vitejs/plugin-react` | 8.4.6 / 6.4.0 | Fast ESM dev server, native worker bundling, route-level code splitting |
| Routing | React Router DOM | 7.18.8 | Lightweight client routes with deep links and URL query state |
| Analytical charts | Apache ECharts (core) | 6.1.0 | Canvas line/bar/pie charts with tree-shaken imports |
| Candles | TradingView Lightweight Charts | 5.4.0 | Purpose-built candlestick/line/volume API with `series.update()` |
| Virtualisation | `@tanstack/react-virtual` | 3.15.4 | Row virtualisation for Stream Explorer and Replay events |
| Icons | `lucide-react` | 1.96.0 | Consistent icon family |
| Validation | `zod` | 4.6.7 | Preferences, alert-rule and import validation |
| Fonts | `@fontsource-variable/manrope`, `@fontsource-variable/jetbrains-mono` | 5.3.2 / 5.3.1 | Self-hosted, no font CDN, offline-capable |
| Tests | Vitest, Testing Library, Playwright, axe-core | 5.1.2, 16.3.3, 1.66.1, 4.14.1 | Unit, integration, E2E and WCAG scans |
| Lint | ESLint + typescript-eslint + React Hooks | 10.17 / 8.77 / 7.1.1 | Flat config, strict hooks rules |

**No global state library.** High-frequency data lives in a dedicated `StreamService` consumed with `useSyncExternalStore`; workspace concerns use focused React contexts.

---

## 5. Architecture overview

```mermaid
flowchart LR
  subgraph Sources
    SIM[Seeded SimulationEngine]
    REP[Recorded replay frames]
    WS[Optional user WebSocket]
  end

  subgraph Worker["stream.worker.ts"]
    GEN[Generate / parse events]
    NORM[Validate + normalise]
    AGG[Metrics + ring buffers + priority sample queue]
    SCHED[Snapshot scheduler 50–500 ms]
  end

  subgraph Main["Main thread"]
    SVC[StreamService external store]
    REACT[React components via useSyncExternalStore]
    ALERT[AlertEvaluator + incident engine]
    VIZ[Incremental Canvas charts + virtualised tables]
    DB[(IndexedDB)]
    LS[(localStorage preferences)]
  end

  SIM --> GEN --> NORM --> AGG --> SCHED -->|"compact snapshot + sampled events"| SVC
  SVC --> REACT --> VIZ
  SVC --> ALERT --> DB
  REACT --> DB
  REACT --> LS
  REP --> VIZ
  WS -->|"normalised valid events, bounded 2,000 queue"| SVC
```

Deeper documentation: [Architecture](docs/ARCHITECTURE.md) · [Performance engineering](docs/PERFORMANCE.md) · [ADRs](docs/adr/README.md).

### Project structure

```text
src/
  app/navigation.ts              Navigation, routes, labels
  components/
    charts/                      EChart wrapper, Sparkline, MarketChart (Lightweight Charts)
    layout/                      AppShell, Sidebar, Topbar, MobileNav, NotificationCenter, DemoGuide
    navigation/CommandPalette.tsx
    ui/                          Primitives + native-dialog Modal / SideDrawer / ConfirmDialog
  domain/
    buffers/ringBuffer.ts        NumericRingBuffer (Float64Array), BoundedQueue
    simulation/                  Deterministic engine, scenario curves, seeded history
    alerts/                      Metrics, evaluator, default rules, catalogue
    incidents/lifecycle.ts       Valid transitions, owner/notes/reopen
    catalog.ts, types.ts         Instruments, services, scenarios, explicit contracts
  features/
    command-center/ markets/ infrastructure/ stream/ alerts/ incidents/
    replay/ performance/ settings/ engineering/
  services/
    stream/                      StreamService, ExternalStreamClient + URL/event validation
    replay/replayService.ts      Deterministic recording, validation, export
    storage/                     IndexedDB wrapper, preferences, workspace store
    export/exporters.ts          CSV/JSON builders with formula-injection guard
    notifications/desktop.ts     Explicit opt-in Notification API helper
  stores/                        Preferences, Toast, Stream, Workspace, UI contexts
  styles/                        Tokens, base, components, shell, page refinements
  utils/                         math, format, random (Mulberry32 + Box–Muller), csv, download, chart theme
  workers/
    stream.worker.ts             Live synthetic pipeline
    benchmark.worker.ts          Optimised benchmark worker
tests/
  unit/ integration/ e2e/        Vitest + Playwright + axe-core
docs/                            Architecture, performance, QA, a11y, security, ADRs, screenshots, benchmark data
```

---

## 6. Stream processing in one page

1. **Generation** — `SimulationEngine` (worker) runs on a deterministic Mulberry32 seed. Each 20 ms tick advances scenarios, services, candles; a virtual credit budget generates events at the requested rate. Excess backlog beyond 250 ms of requested work is shed and counted as `dropped`.
2. **Event mix** — market ticks (38%), infrastructure gauges (34%), gateway request completions/failures (24%), service health status (1.8%), scheduler checkpoints (2.2%). Failure probability follows each service's current synthetic error rate.
3. **Sampling** — warnings/errors/critical events are queued as priority samples; ordinary events are sampled with probability chosen so each snapshot carries roughly 18–20 useful rows. The regular staging buffer is capped; priority overflow evicts oldest and counts a drop.
4. **Snapshotting** — every publication interval the worker builds a frame: 12 quotes with 24-point sparklines, current candles, 7 service snapshots, weighted aggregates and sampled events. Rates are deltas over actual elapsed time.
5. **Main-thread store** — `StreamService` merges candles into bounded books (140 bars max), service history (240 snapshots max), live aggregate history (300 points) and appends events into the configured retention (1,000–8,000). It then notifies `useSyncExternalStore` subscribers once.
6. **Rendering** — ECharts instances update in place; Lightweight Charts calls `series.update()` only when the active bar changes; Stream Explorer rows are virtualised.
7. **Alerting** — an `AlertEvaluator` evaluates enabled rules on each snapshot (not on every event). Triggered rules create an `AlertRecord`, an alert-engine event injected into Stream Explorer, an in-app notification, a toast, an optional desktop notification, and optionally a linked incident.
8. **What is never claimed** — the UI never says React renders 100,000 individual updates per second. Events are aggregated and sampled; only snapshots reach React.

### Honest counter definitions

| Counter | Meaning |
| --- | --- |
| Requested rate | Generator target entered by the operator |
| Generated | Events the worker actually created and admitted in the elapsed time |
| Delivered / sampled | Individual events placed into the bounded UI sample for the snapshot |
| Received (benchmark) | Events admitted from the generator into the bounded inbox; overflow is dropped |
| Processed | Validated events folded into metrics/aggregates/ring buffers |
| Coalesced | Processed events − aggregate snapshots emitted to the main thread |
| Aggregated / s | Compact snapshots emitted at the publication interval |
| Dropped | Requested events shed by the worker backlog cap + inbox overflow + priority-sample eviction |
| Buffer utilisation | Current sampled staging fill (stream) or admitted ÷ inbox capacity peak per tick (benchmark) |

---

## 7. Measured benchmark results (actual, not marketing)

**Two separate runs are preserved; they are not combined.**

| Evidence | When | Labels |
| --- | --- | --- |
| Historical v1: [docs/benchmark-results.json](docs/benchmark-results.json) ? [.csv](docs/benchmark-results.csv) ? [environment](docs/benchmark-environment.json) | 2026-12-25T07:03:31Z | Field named `eventToDisplayMs` / ?Event?display? at the time |
| Post-rename v2: [docs/evidence/benchmark-v2/benchmark-results.json](docs/evidence/benchmark-v2/benchmark-results.json) ? [.csv](docs/evidence/benchmark-v2/benchmark-results.csv) ? [environment](docs/evidence/benchmark-v2/benchmark-environment.json) | 2026-12-25T10:55:24Z | Field renamed `publicationToHandlerMs` / ?Publish?handler?; rAF cadence relabelled |

**Environment (both runs):** Chrome 159.0.8154.113 (headless via Playwright `channel: chrome`), Windows 11 (10.0.26300), Intel Core i5-12400 (12 logical CPUs), 15.6 GB RAM; live synthetic stream running in the same origin. `pnpm benchmark` reproduces the run (set `BENCHMARK_OUT` to choose an output folder).

### v2 run (current labels)

| Strategy | Requested | Duration | Generated/s | Processed/s | Avg proc. ?s | P95 ?s | P99 ?s | Publish?handler avg / P95 ms | rAF cadence avg/min fps | Dropped | Heap ? MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: | ---: |
| Optimized worker | 1,000/s | 5 s | 999 | 999 | 0.461 | 1.905 | 2.962 | 0.115 / 0.395 | 75.8 / 75.0 | 0 | +10.19 |
| Optimized worker | 10,000/s | 5 s | 9,986 | 9,986 | 0.070 | 0.255 | 0.337 | 0.071 / 0.530 | 75.4 / 75.0 | 0 | +9.82 |
| Optimized worker | 50,000/s | 5 s | 49,922 | 49,922 | 0.020 | 0.096 | 0.250 | 0.155 / 0.910 | 75.2 / 75.0 | 0 | ?3.69 |
| Optimized worker | 100,000/s | 5 s | 99,858 | 99,858 | 0.012 | 0.066 | 0.125 | 0.079 / 0.465 | 75.2 / 75.0 | 0 | +9.79 |
| Optimized worker | 100,000/s | 10 s | 99,926 | 99,926 | 0.012 | 0.065 | 0.126 | 0.058 / 0.100 | 75.1 / 75.0 | 0 | +7.35 |
| Naive main thread | 1,000/s | 5 s | 999 | 999 | 1.742 | 4.261 | 4.910 | 0.002 / 0.004 (proxy) | 75.2 / 75.0 | 0 | +4.73 |
| Naive main thread | 2,000/s | 5 s | 1,997 | 1,997 | 1.182 | 1.817 | 2.218 | 0.001 / 0.002 (proxy) | 75.2 / 75.0 | 0 | ?7.01 |

### Historical v1 run (preserved as originally measured)

Optimized worker processed 999 / 9,985 / 49,932 / 99,862 (5 s) / 99,930 (10 s) events/sec at 1k / 10k / 50k / 100k / 100k requested, 0 dropped; naive 999 and 1,997 processed/sec at 1k and 2k requested, 0 dropped. The v1 JSON keeps its original field name `eventToDisplayMs`; it meant the same thing then described more precisely below ? a hand-off measurement, not screen paint.

How to read this honestly:

- **The optimized workload kept up at 100,000 events/sec on this machine.** The synthetic benchmark loop is deliberately lightweight (xorshift values ? typed queue ? validation ? ring buffer/aggregate writes). These numbers should not be generalised to heavier real-world payload parsing or network ingestion.
- **Requested ? achieved by definition.** In v2 at 100k ? 5 s, 99,858 events/sec were generated/processed versus 100,000 requested (99.86%); the 10-second run reached 99,926/sec (99.93%). Zero events were dropped.
- **P50 processing can read 0.000 ?s** because Chrome clamps `performance.now()` to roughly 100 ?s granularity without cross-origin isolation; individual short ticks often measure as 0. Tick time is accumulated over 1,024-event windows and reported as amortised per-event time, so P95/P99 and averages are more informative than P50. Early windows include JIT warm-up, which is why lower rates show higher per-event times.
- **Naive mode is capped at 2,000 events/sec** and is measured as a main-thread proxy. At 2,000/s for 5 s the bounded inbox reached 60.96% occupancy; no overflow occurred during this short run. At longer durations the drop-oldest policy would begin evicting and counting dropped events.
- **Publish?handler latency** measures worker snapshot publication epoch (`performance.timeOrigin + performance.now()`) to the main-thread message handler. It excludes rendering and paint and is **not** a screen-presentation measurement. In naive mode it is a proxy equal to amortised per-event processing time.
- **rAF cadence (~75)** is a `requestAnimationFrame` callback count, not paint duration. `scripts/audit-raf-cadence.mjs` measured ~72.6 fps on `about:blank` in headless Chrome and Edge, 71.8 in Firefox, 62.1 in WebKit: headless Chromium emits at its own ~75 Hz cadence regardless of application load (see `docs/evidence/raf-cadence-audit.json`).
- **Long tasks were 0** on this machine during these workloads; the PerformanceObserver path is still implemented and reports where supported.
- **Memory delta is noisy** (`performance.memory` is a non-standard Chromium estimate affected by GC timing). Negative deltas are real observations, not errors; other browsers show ?Unavailable?.
- Exact figures will vary by run. No value in the docs was extrapolated.

Full methodology: [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

---

## 8. Testing and verification

Executed on the final tree and in GitHub Actions (see `docs/PRODUCTION_VERIFICATION.md`, `docs/CROSS_BROWSER_REPORT.md`, `docs/LIGHTHOUSE_REPORT.md`):

| Check | Command | Result |
| --- | --- | --- |
| TypeScript strict | `pnpm typecheck` | passed |
| ESLint | `pnpm lint` | passed, 0 warnings |
| Unit + integration (Vitest) | `pnpm test` | 9 files, **72 tests passed** |
| Production build | `pnpm build` | passed (route-level chunks, worker chunks, CSP meta, 404 fallback) |
| Playwright E2E ? Chrome 159 (installed) | `pnpm test:e2e` | **16 passed** |
| Playwright E2E ? Edge 159 (installed) | `pnpm test:e2e:edge` | **16 passed** |
| Playwright E2E ? Firefox 162 (Playwright bundle) | `pnpm exec playwright test --project=firefox` | **16 passed** |
| Playwright E2E ? WebKit 27.2 (Playwright bundle) | `pnpm exec playwright test --project=webkit` | **16 passed** (not native Safari) |
| GitHub Actions CI | `.github/workflows/ci.yml` | quality job + E2E matrix (chromium, firefox, webkit) ? see run links in `docs/PRODUCTION_VERIFICATION.md` |
| Accessibility | included in E2E (`responsive-a11y.spec.ts`) | 0 serious/critical WCAG 2.1 A/AA axe violations on 10 routes (dark) and 3 routes (light) in Chrome, Edge, Firefox, WebKit |
| Responsive | included in E2E | no page-level horizontal overflow at 390?844 or 768?1024 across 10 routes |
| Public deployment | `node scripts/verify-deployment.mjs` | 41 checks passed, 0 failed against GitHub Pages |
| Dependency audit | `pnpm audit` | 0 vulnerabilities |
| Secret scan | `gitleaks detect` | 0 leaks |
| Real benchmark | `pnpm benchmark` | v1 and v2 runs recorded, 0 page errors |
| Lighthouse | `node scripts/run-lighthouse.mjs` | see `docs/LIGHTHOUSE_REPORT.md` (dev-mode cold load; limitations documented) |
| Screenshots | `pnpm screenshots` | 17 captures in `docs/screenshots/` with zero page errors |

Test coverage highlights:

- **Unit:** R-7 percentiles, ring buffer wrap/average/reset, bounded queue policies, deterministic engine replay equality, scenario coupling, price shock, error/failure scenarios, event sampling bounds, catch-up/drop accounting, alert operators/cooldown/sustained reset/% change, six default rules quiet at baseline, CPU and NOVA rules firing in their scenarios, incident transitions/assignment/notes/reopen, CSV injection protection, preference validation and import rejection, WebSocket URL/event normalisation, replay determinism/export/import validation, IndexedDB round-trip with `fake-indexeddb`.
- **Integration (jsdom):** PreferencesProvider theme/accent/persistence/reset, ToastProvider rendering/dismissal, modal dialog open/close, ConfirmDialog callbacks, MetricCard/SeverityBadge/Switch/Segmented controls.
- **E2E:** every route, theme persistence, command palette entity + command search, topbar pause/resume/refresh, traffic-spike alert ? auto-incident ? owner/note/status/resolve ? reload persistence, manual incident, rule validation/creation, desktop permission opt-in, watchlist persistence, chart type/symbol switching, comparison, portfolio add/validation, service-failure propagation and service detail, invalid service route, stream virtualisation/search/raw JSON/copy/CSV export/saved filter/columns/WebSocket validation/clear history, replay play/pause/scrub/speed/outage state/export-import round-trip, optimized + naive benchmarks/history/JSON export/reload, mobile bottom nav + drawer, keyboard skip link, axe WCAG scans in dark and light themes.

Details: [docs/QA_REPORT.md](docs/QA_REPORT.md) (historical QA log), [docs/CROSS_BROWSER_REPORT.md](docs/CROSS_BROWSER_REPORT.md), [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md), [docs/PRODUCTION_VERIFICATION.md](docs/PRODUCTION_VERIFICATION.md).

---

## 9. Accessibility

- Target: **WCAG 2.2 AA where practical** (automated scans use WCAG 2.1 A/AA rules available in axe-core 4.14).
- Semantic landmarks (`aside`, `nav`, `header`, `main`), one `h1` per workspace, section `h2` headings, labelled controls, native `<dialog>` focus trapping and restore, visible focus rings, skip link, screen-reader-only status text, `aria-live` toast region, reduced-motion CSS, chart `role="img"` labels and numeric summaries.
- Alert badges always pair colour with text and/or dot shape; red is never the only signal.
- Command palette implements combobox/listbox semantics, arrow navigation, Enter, Escape and scroll-into-view.
- Automated axe scan (Playwright + axe-core): **0 serious or critical violations** on `/command-center`, `/markets`, `/infrastructure`, `/stream`, `/alerts`, `/incidents`, `/replay`, `/performance`, `/settings`, `/engineering` in dark theme and on `/settings`, `/command-center`, `/stream` in light theme, in Chromium, Firefox, WebKit and Edge.
- Manual/keyboard: skip link focus + Enter moves focus to `#main-content` (WebKit/Safari excludes links from default Tab order, so the WebKit test focuses it explicitly); palette Escape closes; mobile nav and More drawer work; pinch/zoom not blocked; reduced-motion media query disables CSS animation/transition durations. No human screen-reader session (NVDA/JAWS/VoiceOver) was performed.
- Lighthouse (dev-mode) flagged mobile touch targets on compact controls; segmented controls, chips, link buttons and small buttons were enlarged to ?28?30 px afterwards. Not re-measured by Lighthouse.

Details: [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).

---

## 10. Security and privacy

- **No backend, no analytics, no third-party scripts, no runtime CDN.** Fonts are bundled via Fontsource.
- **No `dangerouslySetInnerHTML`, `eval`, `new Function` or dynamic HTML injection.** All text is rendered through React escaping. Raw JSON is shown in a `<pre>` text node.
- **Imports validated before use:** preferences via strict Zod schema, alert rules via Zod schema, replay files via structural validator with frame/event caps, 12 MB read cap (8 MB default JSON cap; preferences 1 MB), and confirmation before replacing preferences.
- **CSV exports** prefix strings starting with `=`, `+`, `-`, `@`, tab or carriage return with `'`, reducing spreadsheet formula-injection risk. Numeric negatives remain numbers.
- **External WebSocket URLs** accept only `ws://` or `wss://`, reject embedded credentials, cap length at 512, never persist endpoints/credentials, cap messages at 20 payload fields, validate severity/entity, ignore malformed frames and count them.
- **Desktop notifications** are requested only from an explicit user toggle, never on load. Notification content is never sent to a server.
- **Storage** is scoped to the local origin (`pulsegrid.preferences.v1`, IndexedDB `pulsegrid-local` ? `kv`). Reset controls exist for preferences and workspace data. No secrets or API keys exist in the bundle.
- **CSP:** production HTML carries a meta Content-Security-Policy (`script-src 'self'`, `style-src 'self' 'unsafe-inline'`, `font-src 'self' data:`, `img-src 'self' data: blob:`, `connect-src 'self' ws: wss:`, `worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`) with the theme-init script as an external same-origin file. GitHub Pages cannot send response-level headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors`); HSTS is provided by GitHub Pages. No penetration test was run; `pnpm audit` reported 0 advisories and `gitleaks` 0 leaks on 2026-12-25.

Details: [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) and [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md).

---

## 11. Installation and commands

Requirements: Node.js ≥ 22 (verified on 26.5.0), pnpm 11.9.0 (Corepack or global install), modern Chromium/Firefox/Safari with module Workers and IndexedDB.

```bash
pnpm install
pnpm dev          # Vite dev server at http://localhost:5173
pnpm build        # strict tsc + production build to dist/
pnpm preview      # serve dist/ at http://localhost:4173
pnpm typecheck    # tsc --noEmit
pnpm lint         # ESLint flat config
pnpm test         # Vitest unit + integration
pnpm test:coverage# Vitest with v8 coverage summary
pnpm test:e2e     # Playwright E2E, Chromium project (installed Chrome via channel: chrome)
pnpm test:e2e:all # all projects: chromium (Chrome), firefox, webkit
pnpm test:e2e:edge # E2E in installed Microsoft Edge (channel msedge)
pnpm benchmark    # Real local benchmark -> docs/ (or BENCHMARK_OUT folder)
node scripts/run-lighthouse.mjs   # Lighthouse reports -> docs/evidence/lighthouse/
node scripts/verify-deployment.mjs # Verify the public deployment
pnpm screenshots  # Capture docs/screenshots from the production preview
pnpm verify       # typecheck + lint + test + build
```

Playwright uses the installed Chrome channel (`channel: 'chrome'`), so no browser download is required on this machine. On another machine run `pnpm exec playwright install chrome` or install Google Chrome.

`pnpm benchmark` and `pnpm screenshots` auto-start `vite preview` on port 4173 if no server is already running.

---

## 12. Browser compatibility

| Capability | Chromium (Chrome/Edge) | Firefox | Safari |
| --- | --- | --- | --- |
| Module Web Workers, Offscreen-free | Yes | Yes | Yes (modern) |
| IndexedDB + localStorage | Yes | Yes | Yes |
| `PerformanceObserver('longtask')` | Yes | Limited/absent → shows 0 | Absent → shows 0 |
| `performance.memory` heap estimate | Yes (non-standard) | Unavailable → “Unavailable” | Unavailable → “Unavailable” |
| `Notification` API | Yes | Yes | Yes (Safari 16+ desktop; limited mobile) |
| Canvas, ResizeObserver, Clipboard API | Yes | Yes | Yes |

Verified headless on Windows 11: Chrome 159.0.8154.113, Edge 159.0.4402.78, Playwright Firefox 162.0.1 and Playwright WebKit 27.2 ? 16/16 E2E tests each, plus GitHub Actions on ubuntu-latest. Playwright WebKit is not native Safari; no macOS/iOS Safari, real mobile device or screen-reader session was tested.

---

## 13. Known limitations

- **Synthetic data only.** Prices, issuers, services, scenarios and incidents are fictional and generated locally. Historical aggregate baseline is seeded synthetic, not recorded market history.
- **Stream Explorer receives a sample**, not every generated event. Generated/processed/coalesced/dropped counters cover everything; retained rows are representative.
- **Worker throughput depends on the machine.** 100k events/sec was reached by this lightweight local workload in headless Chrome on an i5-12400; slower devices will show lower measured rates honestly. Requested rate is not a guarantee.
- **Naive mode capped at 2,000 events/sec** to avoid freezing the UI thread. Its purpose is comparison, not unlimited stress.
- **WebSocket has no transport backpressure.** The optional external client cannot slow the sender; its app queue drops oldest and reports counts. No public relay is bundled; users must supply a compatible endpoint.
- **Replay is simulated recording, not screen/video capture.** Replay frames are generated deterministically by stepping the engine and stored/validated as JSON; imported external replays must match that schema.
- **Incident acknowledgement** is modelled as “assign to me + timeline note” rather than a separate status; lifecycle statuses are Investigating, Identified, Monitoring and Resolved.
- **Alert evaluation cadence = snapshot cadence (50–500 ms)**, so sustained conditions are approximate to that interval. `gtForDuration` only implements “remains above”; availability uses “less than”.
- **Light theme axe scan** covered three high-traffic routes rather than all ten; dark theme covered all ten. Automated scans cannot prove full WCAG conformance.
- **No headful GPU/display benchmark or native Safari run** was executed; headless Chrome 159 numbers are the measured benchmark results. rAF cadence in headless mode is an environment artefact (~75 Hz on a blank page), not a paint-cost measurement.
- **P50 processing latency reads 0.000 ?s at several rates** due to browser timer quantisation; average/P95/P99 and window count are more useful. Memory delta is noisy and Chromium-only.
- **Lighthouse evidence is limited.** Deep links on GitHub Pages return HTTP 404 to Lighthouse, and a production preview could not be audited cleanly; the saved Lighthouse reports are dev-mode cold-load runs with the synthetic stream paused, where mobile throttled LCP values are invalid artifacts. See `docs/LIGHTHOUSE_REPORT.md`.
- **GitHub Pages hosting limits.** Deep links return HTTP 404 then boot the SPA via `404.html`; response-level security headers (CSP header, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, frame-ancestors) cannot be set ? CSP is a meta tag only. Hashed assets are cached `max-age=600`, not immutable.
- **CI dependency audit and secret scan** were run locally, not in CI. Dependabot is configured (weekly npm + Actions).
- **No PWA/service-worker offline install** was implemented; normal functionality needs no network once assets are loaded because all assets are bundled.

---

## 14. Documentation index

**Start here:** [Case study](docs/CASE_STUDY.md) ? [Portfolio profile](docs/PORTFOLIO_PROFILE.md) ? [Final report](docs/FINAL_REPORT.md) ? [Production verification](docs/PRODUCTION_VERIFICATION.md)

| Document | Purpose |
| --- | --- |
| [docs/CASE_STUDY.md](docs/CASE_STUDY.md) | Senior-level engineering case study: problem, architecture, pipeline, decisions, challenges, limitations |
| [docs/PORTFOLIO_PROFILE.md](docs/PORTFOLIO_PROFILE.md) | One-line, short, full descriptions, highlights, r?sum? bullets |
| [docs/INTERVIEW_DEMO_SCRIPT.md](docs/INTERVIEW_DEMO_SCRIPT.md) | 5?7 minute live walkthrough |
| [docs/INTERVIEW_QA.md](docs/INTERVIEW_QA.md) | 30 technical questions with answers |
| [docs/INTERVIEW_QUICK_REVISION.md](docs/INTERVIEW_QUICK_REVISION.md) | Compact revision sheet |
| [docs/NEXT_PROJECT_PROPOSAL.md](docs/NEXT_PROJECT_PROPOSAL.md) ? [docs/NEXT_PROJECT_MASTER_PROMPT.md](docs/NEXT_PROJECT_MASTER_PROMPT.md) | Portfolio gap analysis and next project brief (not started) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ? [docs/adr/README.md](docs/adr/README.md) | Mermaid architecture, lifecycle explanations, ADRs 0001?0005 |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | Performance engineering, methodology, benchmark results, caveats |
| [docs/PRODUCTION_VERIFICATION.md](docs/PRODUCTION_VERIFICATION.md) ? [docs/CROSS_BROWSER_REPORT.md](docs/CROSS_BROWSER_REPORT.md) | Public deployment checks and cross-browser results |
| [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) ? [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md) | Audit findings, headers, privacy posture |
| [docs/LIGHTHOUSE_REPORT.md](docs/LIGHTHOUSE_REPORT.md) | Lighthouse conditions, scores and caveats |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) ? [docs/QA_REPORT.md](docs/QA_REPORT.md) | Accessibility evidence and historical QA log |
| [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md) ? [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | Release checklist and honest limitations |
| [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) ? [docs/benchmark-results.json](docs/benchmark-results.json) ? [docs/evidence/benchmark-v2/benchmark-results.json](docs/evidence/benchmark-v2/benchmark-results.json) | Real screenshots and raw measured evidence |

---

## 15. Future improvements

- Add an optional real WebSocket relay example outside the frontend repo and document its server-side backpressure duties.
- WebGPU/WebGL path for very large candle histories after profiling demonstrates a need; current Canvas path already meets targets.
- Service-worker PWA shell with update prompts and cache-version surfacing.
- More replay fixtures authored from real exported sessions and shareable schema version migrations.
- Visual regression baselines in CI across Chromium/Firefox/WebKit and a hosted preview.
- Optional end-to-end encryption/export bundle for preferences + workspace data.

---

## 16. License

MIT © 2026 Ali Ahasan. See [LICENSE](LICENSE).
