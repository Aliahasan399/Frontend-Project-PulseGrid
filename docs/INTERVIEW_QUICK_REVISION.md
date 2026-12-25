# PulseGrid — Interview Quick Revision Sheet

## 1. Project introduction (say this)

“PulseGrid is a frontend-only observability workspace. It simulates a small market and seven services. A Web Worker generates and aggregates the stream; React only gets compact snapshots — not one update per event. It has a virtualised event explorer, alert rules, incidents, replay and a benchmark lab. No backend, no API key, all data simulated.”

**Live:** https://aliahasan399.github.io/Frontend-Project-PulseGrid/

## 2. Architecture in one diagram

```mermaid
flowchart LR
  E[SimulationEngine in stream.worker] -->|20 ms ticks: generate + aggregate| S[Snapshot every 50–500 ms]
  S --> ST[StreamService external store]
  ST -->|useSyncExternalStore| R[React 19 UI]
  ST --> A[AlertEvaluator per snapshot seq]
  R --> C[Canvas: Lightweight Charts + ECharts]
  R --> V[Virtualised tables: TanStack Virtual]
  A --> IDB[(IndexedDB workspace)]
  P[PreferencesProvider] --> LS[(localStorage)]
  WS[Optional WebSocket] --> Q[Bounded 2,000 queue] --> ST
  BW[benchmark.worker] --> LAB[Performance Laboratory]
```

## 3. Five most important technical decisions

1. **Worker owns processing; snapshots own rendering.** No React update per event. `useSyncExternalStore` + `StreamService`.
2. **Bounded by construction.** Float64Array ring buffer, bounded queues with explicit drop policies, fixed retention caps (events 1–8k, candles 140, service history 240, live history 300, benchmark history 40).
3. **Honest counters and labels.** Requested ≠ generated ≠ received ≠ processed ≠ aggregated; publish→handler latency excludes paint; rAF cadence is not paint.
4. **Incremental Canvas charts + virtualisation.** Lightweight Charts `series.update()`, ECharts stable instance, only visible rows in DOM.
5. **Validated local-first persistence.** Zod preferences, immediate IndexedDB workspace writes, validated replay import/export, CSV formula-injection guard.

## 4. Important measured results (Chrome 159 headless, i5-12400, 15.6 GB RAM, synthetic workload)

| Requested | Duration | Processed/s | Dropped | Avg proc. | Publish→handler avg/P95 | rAF cadence |
| ---: | ---: | ---: | ---: | ---: | --- | --- |
| 10,000/s | 5 s | 9,986 | 0 | 0.070 µs | 0.071 / 0.530 ms | 75.4 / 75 fps |
| 100,000/s | 5 s | 99,858 | 0 | 0.012 µs | 0.079 / 0.465 ms | 75.2 / 75 fps |
| 100,000/s | 10 s | 99,926 | 0 | 0.012 µs | 0.058 / 0.100 ms | 75.1 / 75 fps |

Naive main thread: 1,000/s → 999/s, 1.742 µs avg, buffer 30.5%; 2,000/s → 1,997/s, 1.182 µs avg, buffer 61.0%.  
Always add: “lightweight synthetic loop, headless Chrome, ~75 Hz is the headless rAF cadence (even blank page), P50 often 0 due to 100 µs timer clamp, not production telemetry.”

## 5. Six major limitations

1. Synthetic data only — no real market or infrastructure feed.
2. Optional WebSocket not tested against a live relay; no browser transport backpressure — app queue only.
3. Benchmark is a synthetic micro-workload; heap via `performance.memory` is Chromium-only and noisy.
4. Tested: Chrome/Edge 159, Playwright Firefox 162, Playwright WebKit 27.2 on Windows 11 headless. **No native Safari, no real mobile, no screen reader session.**
5. Frontend-only: no sync across devices; alert cadence = snapshot cadence; replay is JSON frames not video.
6. GitHub Pages has no response headers (CSP meta only; deep links return HTTP 404 then SPA boots); Lighthouse mobile dev-mode numbers are distorted by dev module waterfall.

## 6. Ten key concepts to be able to explain

1. `useSyncExternalStore` — subscribe + getSnapshot, external store, tear-free reads.
2. Structured clone — worker messaging copies objects; transferables move ArrayBuffers; no SharedArrayBuffer needed here.
3. Circular buffer — fixed capacity, overwrite oldest, O(1) push, running sum.
4. Batching — many events → one snapshot → one React render.
5. Backpressure — slow producer; browser WebSocket lacks it; bounded queues + dropped counters.
6. DOM virtualisation — render only visible rows + overscan.
7. Incremental chart update — `series.update()` vs `setData`; stable chart instance.
8. Discriminated union — worker message contracts narrowed by `kind`/`type`.
9. R-7 percentile — linear interpolation between sorted ranks.
10. Timestamp domains — worker/window `performance.now()` zeros differ; shared epoch uses `timeOrigin + now()`; publish→handler ≠ paint.

## 7. Demonstration sequence (5–7 min)

1. Command Center — live status, simulated labels, pulse chart, pause/resume.
2. Infrastructure → **Traffic Spike** → CPU/latency rise.
3. Stream Explorer — counters, virtualised rows, search, inspect JSON.
4. Alert Center — real alert fires → Acknowledge.
5. Incidents — linked incident → assign Maya Chen → note → Identified → Monitoring → Resolve.
6. Performance Lab — optimized 10k × 5 s run → explain requested vs processed vs dropped, publish→handler label.
7. Engineering Showcase / talk: worker, snapshot, virtualisation, bounded buffers, chart updates, trade-offs.

## 8. Vocabulary

snapshot · publication interval · coalesced · ring buffer · bounded queue · drop-oldest · backpressure · structured clone · `useSyncExternalStore` · external store · virtualisation · overscan · incremental series update · discriminated union · R-7 percentile · timer quantisation · publish→handler latency · rAF cadence · IndexedDB transaction · Zod schema · CSV formula injection · CSP · SPA fallback.

## 9. If stuck — three sentences that work

- “The worker processes every generated event, but only a compact snapshot and a bounded sample reach React.”
- “Requested rate is an input; the measured result is lower and reported separately with dropped counters.”
- “The weakest part is that the benchmark is a lightweight synthetic loop in headless Chrome — here’s what I’d test next: heavier payloads, a long soak, and response-level CSP on a host that supports headers.”
