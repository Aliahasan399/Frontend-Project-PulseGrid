# PulseGrid — Real-Time Intelligence & Observability

**Browser-native market intelligence and infrastructure observability, built frontend-only with React, TypeScript, Web Workers, typed-array buffers, Canvas charts and virtualised tables.**

All market prices, service metrics, alerts and incidents are **simulated locally**. PulseGrid has no backend, no account system, no API keys and no mandatory network connection.

- **Live demo build:** run `pnpm install && pnpm build && pnpm preview` → <http://localhost:4173>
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
- Displays requested rate, generated/received/processed/aggregated rates, coalesced/dropped events, buffer utilisation/peak, processing avg/P50/P95/P99, event-to-display avg/P95, rAF frame rate, long tasks and heap delta where available.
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

Full raw data: [docs/benchmark-results.json](docs/benchmark-results.json) · [docs/benchmark-results.csv](docs/benchmark-results.csv) · environment: [docs/benchmark-environment.json](docs/benchmark-environment.json).

**Environment:** Chrome 159.0.8154.113 (headless via Playwright `channel: chrome`), Windows 11 (10.0.26300), Intel Core i5-12400 (12 logical CPUs), 15.6 GB RAM. Measured 2026-12-25T07:03:31Z while the live synthetic stream was running in the background. `pnpm benchmark` reproduces the run.

| Strategy | Requested | Duration | Generated/s | Processed/s | Avg proc. µs | P50 µs | P95 µs | P99 µs | Event→display avg / P95 ms | avg / min FPS | Dropped | Heap Δ MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: | ---: |
| Optimized worker | 1,000/s | 5 s | 999 | 999 | 0.521 | 0.000 | 1.942 | 3.394 | 0.208 / 1.295 | 75.2 / 75.0 | 0 | +9.33 |
| Optimized worker | 10,000/s | 5 s | 9,985 | 9,985 | 0.122 | 0.096 | 0.384 | 0.778 | 0.386 / 1.030 | 75.4 / 75.0 | 0 | +11.10 |
| Optimized worker | 50,000/s | 5 s | 49,932 | 49,932 | 0.062 | 0.000 | 0.278 | 0.421 | 0.409 / 2.270 | 75.6 / 75.0 | 0 | −3.39 |
| Optimized worker | 100,000/s | 5 s | 99,862 | 99,862 | 0.026 | 0.000 | 0.113 | 0.336 | 0.113 / 0.425 | 75.6 / 75.0 | 0 | +23.94 |
| Optimized worker | 100,000/s | 10 s | 99,930 | 99,930 | 0.012 | 0.000 | 0.065 | 0.141 | 0.147 / 0.925 | 75.1 / 75.0 | 0 | +22.17 |
| Naive main thread | 1,000/s | 5 s | 999 | 999 | 1.863 | 1.786 | 3.597 | 4.086 | 0.002 / 0.004 (proxy) | 75.2 / 75.0 | 0 | +30.42 |
| Naive main thread | 2,000/s | 5 s | 1,997 | 1,997 | 0.911 | 0.889 | 1.703 | 2.044 | 0.001 / 0.002 (proxy) | 75.2 / 75.0 | 0 | −9.62 |

How to read this honestly:

- **The optimized workload kept up at 100,000 events/sec on this machine.** The synthetic benchmark loop is deliberately lightweight (xorshift values → typed queue → validation → ring buffer/aggregate writes). These numbers should not be generalised to heavier real-world payload parsing or network ingestion.
- **Requested ≠ achieved by definition.** At 100k × 5 s, 99,862 events/sec were generated/processed versus 100,000 requested (99.86%); the 10-second run reached 99,930/sec (99.93%). Zero events were dropped.
- **P50 processing can read 0.000 µs** because Chrome clamps `performance.now()` to roughly 100 µs granularity without cross-origin isolation; individual short ticks often measure as 0. We accumulate tick time over 1,024-event windows and report the amortised per-event time, so P95/P99 and averages are more informative than P50 at low rates. Early windows include JIT warm-up, which is why lower rates show higher per-event times.
- **Naive mode is capped at 2,000 events/sec** and is measured as a main-thread proxy. At 2,000/s for 5 s the bounded inbox reached 60.94% occupancy; no overflow occurred during this short run. At longer durations the drop-oldest policy would begin evicting and counting dropped events.
- **FPS (~75)** is a `requestAnimationFrame` approximation in headless Chrome, not a paint-latency measurement. Headful rendering and different displays will differ.
- **Long tasks were 0** on this fast machine during these workloads; the PerformanceObserver path is still implemented and reports where supported.
- **Memory delta is noisy** (`performance.memory` is a non-standard Chromium estimate affected by GC timing). Negative deltas are real observations, not errors; other browsers show “Unavailable”.
- **Event-to-display latency** measures worker publication → main-thread message handler using shared epoch time (not `performance.now()` zero, which differs between worker and window). Browser paint time is excluded. In naive mode it is a proxy equal to amortised per-event processing time.
- These were **headless Chrome 159** runs; the app itself runs in regular desktop Chrome/Edge. Exact figures will vary by run. No value in the docs was extrapolated.

---

## 8. Testing and verification

Executed on the final tree (commands and observed results):

| Check | Command | Result |
| --- | --- | --- |
| TypeScript strict | `pnpm typecheck` | passed |
| ESLint | `pnpm lint` | passed |
| Unit + integration (Vitest) | `pnpm test` | 9 files, 72 tests passed |
| Production build | `pnpm build` | passed (route-level chunks, worker chunks emitted) |
| Playwright E2E | `pnpm test:e2e` | see `docs/QA_REPORT.md` for final count |
| Accessibility | included in E2E (`responsive-a11y.spec.ts`) | 0 serious/critical WCAG 2.1 A/AA axe violations on 10 routes (dark) and 3 routes (light) |
| Responsive | included in E2E | no page-level horizontal overflow at 390×844 or 768×1024 across 10 routes |
| Real benchmark | `pnpm benchmark` | 7 runs recorded in `docs/benchmark-results.*` |
| Screenshots | `pnpm screenshots` | 17 captures in `docs/screenshots/` with zero page errors |

Test coverage highlights:

- **Unit:** R-7 percentiles, ring buffer wrap/average/reset, bounded queue policies, deterministic engine replay equality, scenario coupling, price shock, error/failure scenarios, event sampling bounds, catch-up/drop accounting, alert operators/cooldown/sustained reset/% change, six default rules quiet at baseline, CPU and NOVA rules firing in their scenarios, incident transitions/assignment/notes/reopen, CSV injection protection, preference validation and import rejection, WebSocket URL/event normalisation, replay determinism/export/import validation, IndexedDB round-trip with `fake-indexeddb`.
- **Integration (jsdom):** PreferencesProvider theme/accent/persistence/reset, ToastProvider rendering/dismissal, modal dialog open/close, ConfirmDialog callbacks, MetricCard/SeverityBadge/Switch/Segmented controls.
- **E2E:** every route, theme persistence, command palette entity + command search, topbar pause/resume/refresh, traffic-spike alert → auto-incident → owner/note/status/resolve → reload persistence, manual incident, rule validation/creation, desktop permission opt-in, watchlist persistence, chart type/symbol switching, comparison, portfolio add/validation, service-failure propagation and service detail, invalid service route, stream virtualisation/search/raw JSON/copy/CSV export/saved filter/columns/WebSocket validation/clear history, replay play/pause/scrub/speed/outage state/export-import round-trip, optimized + naive benchmarks/history/JSON export/reload, mobile bottom nav + drawer, keyboard skip link, axe WCAG scans in dark and light themes.

Manual checks, limitations and remaining gaps are recorded in [docs/QA_REPORT.md](docs/QA_REPORT.md) and [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).

---

## 9. Accessibility

- Target: **WCAG 2.2 AA where practical** (automated scans use WCAG 2.1 A/AA rules available in axe-core 4.14).
- Semantic landmarks (`aside`, `nav`, `header`, `main`), one `h1` per workspace, section `h2` headings, labelled controls, native `<dialog>` focus trapping and restore, visible focus rings, skip link, screen-reader-only status text, `aria-live` toast region, reduced-motion CSS, chart `role="img"` labels and numeric summaries.
- Alert badges always pair colour with text and/or dot shape; red is never the only signal.
- Command palette implements combobox/listbox semantics, arrow navigation, Enter, Escape and scroll-into-view.
- Automated axe scan (Playwright + axe-core): **0 serious or critical violations** on `/command-center`, `/markets`, `/infrastructure`, `/stream`, `/alerts`, `/incidents`, `/replay`, `/performance`, `/settings`, `/engineering` in dark theme and on `/settings`, `/command-center`, `/stream` in light theme after token/contrast fixes.
- Manual: skip link focus + Enter moves focus to `#main-content`; palette Escape closes; mobile nav and More drawer work; pinch/zoom not blocked (`viewport` has no `user-scalable=no`); reduced-motion media query disables CSS animation/transition durations; headless Chrome testing was used rather than a human screen-reader session.

Details: [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).

---

## 10. Security and privacy

- **No backend, no analytics, no third-party scripts, no runtime CDN.** Fonts are bundled via Fontsource.
- **No `dangerouslySetInnerHTML`, `eval`, `new Function` or dynamic HTML injection.** All text is rendered through React escaping. Raw JSON is shown in a `<pre>` text node.
- **Imports validated before use:** preferences via strict Zod schema, alert rules via Zod schema, replay files via structural validator with frame/event caps, 12 MB read cap (8 MB default JSON cap; preferences 1 MB), and confirmation before replacing preferences.
- **CSV exports** prefix strings starting with `=`, `+`, `-`, `@`, tab or carriage return with `'`, reducing spreadsheet formula-injection risk. Numeric negatives remain numbers.
- **External WebSocket URLs** accept only `ws://` or `wss://`, reject embedded credentials, cap length at 512, never persist endpoints/credentials, cap messages at 20 payload fields, validate severity/entity, ignore malformed frames and count them.
- **Desktop notifications** are requested only from an explicit user toggle, never on load. Notification content is never sent to a server.
- **Storage** is scoped to the local origin (`pulsegrid.preferences.v1`, IndexedDB `pulsegrid-local` → `kv`). Reset controls exist for preferences and workspace data. No secrets or API keys exist in the bundle.
- **Limits:** this is a static frontend; there is no server-side CSP header included (hosting can add one), and browser extensions or someone with local device access can read local storage. No penetration test or SAST was run beyond dependency/lint checks.

Details: [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md).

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
pnpm test:e2e     # Playwright E2E (installed Chrome via channel: chrome)
pnpm benchmark    # Real local benchmark → docs/benchmark-results.{json,csv}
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

Verified in Chrome 159 only. Firefox/Safari compatibility is designed for but not executed in this environment.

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
- **No headful GPU/display benchmark or Firefox/Safari run** was executed; headless Chrome 159 numbers are the only measured results. rAF FPS in headless mode is an approximation and not a paint-cost measurement.
- **P50 processing latency reads 0.000 µs at several rates** due to browser timer quantisation; average/P95/P99 and window count are more useful. Memory delta is noisy and Chromium-only.
- **CI workflow not included/run.** All verification was local on the target machine.
- **No public deployment** was requested or performed; the repo and local preview are the deliverables. PWA/service-worker offline install was considered optional and not implemented; normal functionality already requires no network because all assets are bundled.

---

## 14. Documentation index

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — diagrams and lifecycle explanations
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md) — performance engineering + benchmark methodology/results
- [docs/QA_REPORT.md](docs/QA_REPORT.md) — commands, results, E2E coverage, manual checks
- [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) — automated and manual accessibility evidence
- [docs/SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md) — inspected scope and findings
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md) — honest constraints and future improvements
- [docs/FINAL_REPORT.md](docs/FINAL_REPORT.md) — A–L portfolio delivery report
- [docs/PHASE_0_ASSESSMENT.md](docs/PHASE_0_ASSESSMENT.md) — verified environment and early decisions
- [docs/adr/README.md](docs/adr/README.md) — architecture decision records
- [docs/benchmark-results.json](docs/benchmark-results.json) / [.csv](docs/benchmark-results.csv)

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
