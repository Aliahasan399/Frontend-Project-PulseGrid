# Performance Engineering & Benchmark Methodology

## 1. Why not React state per event?

At 100,000 events/sec, one React state update per event would mean 100,000 renders, reconciliations and commit passes per second. Even at 1,000/sec it floods the scheduler, blocks input and turns telemetry into UI jank. PulseGrid separates **processing frequency** from **presentation frequency**:

- Worker processes events continuously (20 ms generation ticks, 8 ms benchmark ticks).
- Main thread receives at most one compact snapshot per publication interval (50–500 ms; default 200 ms).
- Charts and Canvas are updated in place; tables virtualise rows.

## 2. Strategies compared in Performance Laboratory

| | Optimized worker | Naive main thread |
| --- | --- | --- |
| Where generation/validation/aggregation run | Dedicated worker | Main thread |
| Per-event allocation | Typed-array inbox of numeric values | JS object `{id,timestamp,value,source}` per event |
| UI notification | One compact snapshot per publication interval | React state setter call per event; React batches within a timer tick |
| Inbox | Bounded typed array (user-selectable capacity) | Bounded array, drop-oldest, dropped counter |
| Requested rate range | 100 – 100,000 events/sec | 100 – 2,000 events/sec safety cap |
| Event-to-display measurement | Worker publish epoch → main handler time (excludes paint) | Proxy: amortised per-event main-thread processing time |

## 3. Buffer management

- `NumericRingBuffer` (Float64Array): fixed capacity, write index, count, running sum, chronological logical access, O(1) push, O(n log n) percentile via copied sort. Used in benchmark worker for processed values and latency windows, and in naive mode for latency windows.
- `BoundedQueue<T>`: explicit overflow policy (`drop-oldest` / `drop-newest`), used for external WebSocket events.
- Stream retention: UI events capped by preference (1,000 / 2,500 / 5,000 / 8,000); priority sample buffer capped at 3× sample limit and evicts oldest with drop count; regular sample buffer capped at 2× sample limit; service history 240 snapshots; candles 140 bars; live aggregate history 300 points.
- Reservoirs/queues never grow with uptime; stores reset on reload.

## 4. Rendering control

- **ECharts**: single initialized instance per chart container; option changes call `setOption({ notMerge: true })`; `ResizeObserver` triggers `resize()`; disposed on unmount. Animation is controlled by the `chartAnimations` preference. ECharts is loaded only in chunks that need it.
- **Lightweight Charts**: chart created once per symbol/theme/style/grid combination. Initial data is set once when bars first arrive; subsequent snapshots use `series.update()` for equal (replace) or newer (append) timestamps. Volume histogram updates alongside prices.
- **Virtualised tables**: `@tanstack/react-virtual` with fixed 32/38 px row estimate and 10–14 overscan. Stream header stays sticky; horizontal overflow is confined to the table scroller.
- **Timeline scrubber** in Replay is a virtual clock only; no engine/worker work happens during playback.

## 5. Benchmark methodology (what is measured vs approximated)

| Metric | How measured | Classification |
| --- | --- | --- |
| Requested rate | Configuration input | Input, not a result |
| Generated events/rate | Worker counter incremented per admitted generated event; rate = count / actual elapsed time; per-progress rates use delta / elapsed interval | Directly measured |
| Received events/rate | Count admitted into bounded inbox (overflow dropped) | Directly measured |
| Processed events/rate | Count validated and processed through ring-buffer/window loop | Directly measured |
| Aggregated updates/sec | Count of aggregate snapshot messages posted at publication interval ÷ elapsed | Directly measured |
| Coalesced events | `processedEvents − aggregatedEvents` (events folded into aggregates instead of individual delivery) | Derived from measured counters |
| Dropped events | Backlog-cap shedding (`credit > rate×0.25s`) + inbox overflow | Directly measured |
| Buffer utilisation | Current tick admitted ÷ capacity; peak across ticks | Directly measured |
| Avg processing µs | Σ tick processing ms × 1000 ÷ processed events | Directly measured, timer-quantised |
| P50/P95/P99 processing µs | R-7 percentiles over amortised windows: 1,024 events in worker mode, 256 events in naive mode | Sampled / amortised; Chrome clamps `performance.now()` near 100 µs without cross-origin isolation, so short ticks read 0; window averages reduce noise but P50 can still be 0 at some rates |
| Event-to-display latency | Optimised: `worker publish epoch (performance.timeOrigin + performance.now())` to `performance.timeOrigin + performance.now()` in the main-thread handler. Naive: proxy = avg processing ms | Hand-off latency (excludes browser paint); direct in optimized, proxy in naive |
| Frame rate | `requestAnimationFrame` callback count ÷ elapsed; min over 500 ms windows | Approximation; headless refresh ~75 Hz here; not a paint-duration measurement |
| Long tasks | `PerformanceObserver` `longtask` entries where supported, count + total duration | Direct where supported; 0 when unsupported |
| JS heap start/end/delta | `performance.memory.usedJSHeapSize` (Chromium-only, non-standard, GC/noise affected) | Approximate; reported “Unavailable” elsewhere |
| Chart/DOM render cost | Not isolated inside benchmark loop | Known gap; explained in UI and docs |

### Measurement bug fixed during development

An initial implementation computed worker publish time with `performance.now()` in the worker and subtracted it from `performance.now()` in the window. Worker and window `performance.now()` zero points differ, which produced misleading multi-second “display latency” that grew with worker lifetime. It now uses `performance.timeOrigin + performance.now()` (shared epoch) on both sides. Processing latency sampling was also moved from cumulative chunk timestamps to tick-time accumulation over fixed windows.

## 6. Actual results

**Environment:** Chrome `159.0.8154.113` headless via Playwright `channel: chrome`, Windows 11 build 10.0.26300, Intel Core i5-12400 (12 logical CPUs), 15.6 GB RAM, Intel UHD Graphics 730 (not used). Recorded 2026-12-25T07:03:31Z. Command: `pnpm benchmark` against production preview; live synthetic stream was active in the same origin. Raw: `docs/benchmark-results.json`, `docs/benchmark-results.csv`, `docs/benchmark-environment.json`.

### Optimized worker

| Requested | Duration | Generated/s | Received/s | Processed/s | Aggregated/s | Gen. events | Processed events | Dropped | Coalesced | Avg µs | P50 µs | P95 µs | P99 µs | Avg disp ms | P95 disp ms | Avg/min FPS | Long tasks | Heap Δ MB | Buffer peak |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 1,000 | 5 s | 999 | 999 | 999 | 9.6 | 4,993 | 4,993 | 0 | 4,945 | 0.521 | 0.000 | 1.942 | 3.394 | 0.208 | 1.295 | 75.2 / 75.0 | 0 (0 ms) | +9.33 | 0.15% |
| 10,000 | 5 s | 9,985 | 9,985 | 9,985 | 9.6 | 49,926 | 49,926 | 0 | 49,878 | 0.122 | 0.096 | 0.384 | 0.778 | 0.386 | 1.030 | 75.4 / 75.0 | 0 (0 ms) | +11.10 | 0.61% |
| 50,000 | 5 s | 49,932 | 49,932 | 49,932 | 9.4 | 249,660 | 249,660 | 0 | 249,613 | 0.062 | 0.000 | 0.278 | 0.421 | 0.409 | 2.270 | 75.6 / 75.0 | 0 (0 ms) | −3.39 | 6.87% |
| 100,000 | 5 s | 99,862 | 99,862 | 99,862 | 9.6 | 499,309 | 499,309 | 0 | 499,261 | 0.026 | 0.000 | 0.113 | 0.336 | 0.113 | 0.425 | 75.6 / 75.0 | 0 (0 ms) | +23.94 | 6.77% |
| 100,000 | 10 s | 99,930 | 99,930 | 99,930 | 9.6 | 999,300 | 999,300 | 0 | 999,204 | 0.012 | 0.000 | 0.065 | 0.141 | 0.147 | 0.925 | 75.1 / 75.0 | 0 (0 ms) | +22.17 | 6.04% |

### Naive main thread

| Requested | Duration | Generated/s | Processed/s | Aggregated/s | Avg µs | P50 µs | P95 µs | P99 µs | Avg/P95 display proxy ms | Avg/min FPS | Dropped | Heap Δ MB | Buffer peak |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: | ---: | ---: |
| 1,000 | 5 s | 999 | 999 | 9.0 | 1.863 | 1.786 | 3.597 | 4.086 | 0.002 / 0.004 | 75.2 / 75.0 | 0 | +30.42 | 30.47% |
| 2,000 | 5 s | 1,997 | 1,997 | 9.0 | 0.911 | 0.889 | 1.703 | 2.044 | 0.001 / 0.002 | 75.2 / 75.0 | 0 | −9.62 | 60.94% |

### Interpretation and caveats

- The optimized worker **kept up with 100,000 requested events/sec** in these runs (99.86% at 5 s, 99.93% at 10 s). The synthetic event workload is intentionally light: xorshift values → typed inbox → validation/normalisation → ring buffer/latest-by-key/window writes. Do not extrapolate to JSON parsing of large payloads or network transports.
- Achieved rates are slightly below requested targets (by 0.03–0.14% at 100k) because credit is floored into integer event counts and time-sliced ticks; no silent rounding-up occurs.
- **No dropped events** in these runs: the loop kept up and inbox capacity (16,384) was never exceeded by an 8 ms tick, even at 100k/sec (~800 events/tick). Drops would appear if the worker lagged beyond 250 ms credit (backlog cap) or if a tick's intake exceeded capacity on a slower machine.
- Naive mode buffer occupancy grew linearly (30.47% at 1,000/s × 5 s; 60.94% at 2,000/s × 5 s) as expected for a bounded inbox that is never drained. With a longer run it would reach 100% and start counting evictions.
- Naive average processing per event is roughly 1–3.6 µs vs optimized sub-µs, consistent with per-event object allocation and a React state setter call. Naive “event-to-display” is a proxy, not a worker-to-main hand-off.
- Headless Chrome ran the rAF loop at ~75 Hz; avg/min FPS near 75 during all runs shows the optimized worker did not starve the main thread at these workloads. This does not measure paint duration.
- JS heap deltas are noisy/negative in some runs due to GC; they are estimates from non-standard `performance.memory`, not leaks or proof of stability. Long-running stability was not soak-tested for hours.
- P50 = 0.000 µs reflects timer quantisation (see §5). Early windows include JIT warm-up; shorter/slower runs therefore show higher amortised latency than steady-state 100k runs.
- Reproduce with `pnpm benchmark`; results will vary by run and machine.

## 7. Long-running memory controls

- Worker engine pre-allocates candle history per instrument (≤140 bars), fixed-size sample buffers, and no unbounded event log.
- Main store trims events on every append; candle/service/history arrays splice from the front; alert/incident/notification arrays cap on every write.
- Replay caches one recording per selected session; imported replay files are size- and frame-capped. Benchmark worker is terminated after every run; FPS rAF and PerformanceObserver are disconnected on stop/error/unmount.
- Charts dispose on unmount; ResizeObserver disconnects.
- Preferences and workspace reset controls clear state; retained event buffer can be cleared independently.

## 8. Bundle observations

Production build emits route-level lazy chunks and a shared chart/theme chunk (ECharts core). Largest observed chunks in the build log: chart/ECharts shared chunk ~549 kB minified (186 kB gzip), entry ~459 kB minified (142 kB gzip), Markets page ~195 kB (Lightweight Charts + page logic), other feature chunks 11–40 kB. Bundle sizes are from Vite output, not a Lighthouse score.

## 9. Future performance work

- Record paint duration via Event Timing API where available and report separately from handler latency.
- Add optional throughput verification using heavier payload parsing (JSON strings) to compare worker throughput under realistic work.
- Soak test 30–60 minutes at 10k–25k/s with manual heap snapshots to document long-run memory plateau.
- Visual regression + CI runner benchmark baseline on a fixed browser build.
