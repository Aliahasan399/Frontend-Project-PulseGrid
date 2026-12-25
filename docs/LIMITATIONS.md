# Known Limitations & Future Work

## Product scope

- **Simulated only.** Markets, issuers, services, metrics, incidents and scenarios are synthetic. Seeded aggregate history is generated locally for baseline charts. Nothing is a real exchange feed, real telemetry or investment advice.
- **Frontend-only.** No backend, auth, database, paid API or cloud dependency. Data does not sync across browsers/devices. Clearing site data erases local workspace state.
- **Sample vs stream.** Stream Explorer rows are a bounded sample delivered with snapshots; generated/processed/coalesced counters describe all events. Users wanting every raw event would need a different transport/storage architecture.
- **Optional WebSocket is unverified against a live relay.** Protocol validation, normalisation, retry UI and URL checks are tested; no real third-party endpoint was connected. Browser WebSocket has no transport backpressure; overload handling is an app-level 2,000-event queue.
- **Replay is schema-based simulation recording.** It reconstructs frames from deterministic seeds (built-in) or validated imported `pulsegrid.replay` JSON; it is not a screen recorder or arbitrary market data player.

## Behavioural simplifications

- Alert evaluation runs per snapshot (default 200 ms), not continuously. Sustained-duration timing resolution is bounded by snapshot cadence. `gtForDuration` only covers “remains above”; availability uses “less than”.
- Auto-incidents are created only for rules with `autoIncident`; duplicate creation is suppressed while an open incident exists or for 10 minutes after a resolved one for the same rule.
- Incident acknowledgement is modelled as assigning to “You” plus a timeline note; there is no separate acknowledged status.
- Cooldowns can re-fire an alert if a condition remains true after cooldown; notifications and alert history continue while duplicate incidents are suppressed.
- Scenario loops repeat every 60 seconds; behaviour beyond one cycle is periodic, not endlessly varied.
- Portfolio is manual simulated holdings; no order book, trade execution, fees, tax or short positions.
- Benchmark naive mode is capped at 2,000 events/sec and only two strategies are compared.
- Imported external events become alert-inspectable rows; infrastructure/market metric simulation does not ingest arbitrary external telemetry into service models.

## Performance measurement limits

- Benchmarks were measured in **headless Chrome 159** on Windows 11, i5-12400, 15.6 GB RAM; headful Chrome/Edge, Firefox and Safari numbers were not collected. FPS ~75 is headless rAF approximation, not paint latency.
- Achieved 100k/s depends on the deliberately lightweight synthetic loop; heavier payload parsing would reduce achievable throughput. Requested rates are never guaranteed.
- `performance.now()` quantisation (~100 µs) makes P50 processing often 0.000 µs; values are amortised over 1,024-event windows (worker) / 256-event windows (naive). JIT warm-up affects early windows. Memory delta via `performance.memory` is non-standard, noisy and can be negative; unavailable in Firefox/Safari.
- Long tasks were 0 in runs on this machine; longtask observation is unsupported in some browsers and then reads 0. Chart-draw time and browser paint are not isolated. No multi-hour soak test was run.

## Accessibility & responsive coverage

- Automated axe scans cover all 10 routes in dark theme and 3 routes in light theme; other light routes were not individually scanned. No screen-reader manual session (NVDA/JAWS/VoiceOver) was run.
- Canvas charts expose `role="img"` labels and adjacent numeric summaries rather than full keyboard-navigable data tables. No data-table toggle for every chart.
- Some dense table/toolbar controls are below 24×24 CSS px; primary actions meet larger sizing.
- Responsive verification covers 390×844 and 768×1024 plus 1440×900 screenshots; very small 320 px and large 4K/ultrawide displays were not exhaustively tested.

## Engineering & delivery gaps

- No CI workflow was executed; all checks ran locally.
- No PWA/service worker/offline install manifest; offline normal use works once assets are loaded/cached by the browser and simulation runs locally, but install prompt/offline cold start are not implemented.
- No Lighthouse/performance trace or dependency CVE audit (`pnpm audit`) was produced; run before public hosting and add HTTP security headers at the hosting layer.
- ECharts + shared chart chunk is large (~549 kB minified / 186 kB gzip); route-level splitting keeps it out of most small pages but Markets still loads both chart libraries. Could defer compare/portfolio charts or lazy-load ECharts on demand.
- External desktop notification delivery itself was not verified in headless mode; permission/Opt-in UI path was.
- Git commits are phase-based and pushed to `main` of the public repo; no release tag or deployment was created.

## Future improvements

1. Add a reference WebSocket relay (outside this repo) documenting server pacing and send-side backpressure.
2. Event Timing API paint latency, 30–60 minute soak tests, CI benchmark baselines, Firefox/WebKit runs.
3. Lazy-load ECharts where only used below the fold; evaluate a smaller analytical chart implementation if bundle budget tightens.
4. PWA shell with update prompt and cache versioning.
5. Screen-reader audit, 320 px pass, and data-table alternatives for charts.
6. Hosting headers/CSP, `pnpm audit` gate, and preview deployment workflow.
