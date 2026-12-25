# Architecture

## 1. Principles

1. **The main thread renders; the worker computes.** High-frequency generation, validation, scenario mathematics and aggregation live in `src/workers/stream.worker.ts` and `src/workers/benchmark.worker.ts`.
2. **React never owns individual telemetry events.** The live stream is exposed through `StreamService` (external store) and consumed with `useSyncExternalStore`. A snapshot is published at the configured interval (default 200 ms), not per event.
3. **Bounded by construction.** Every high-volume structure has a fixed capacity or explicit retention limit.
4. **Explicit contracts.** Domain entities and worker messages are typed in `src/domain/types.ts`; external data is validated at boundaries.
5. **Honest accounting.** Generated, delivered, processed, coalesced, dropped and aggregated quantities are distinct counters.

## 2. High-level architecture

```mermaid
flowchart TB
  subgraph Browser["Browser (no backend)"]
    subgraph UI["React 19 UI"]
      Shell[AppShell / Sidebar / Topbar / Palette / Notifications]
      Pages[Command Center · Markets · Infrastructure · Stream · Alerts · Incidents · Replay · Performance Lab · Settings · Engineering]
      Charts[ECharts 6 Canvas + Lightweight Charts 5]
      Virt[TanStack Virtual tables]
    end

    subgraph Stores["State & services"]
      Pref[PreferencesProvider → localStorage]
      StreamSvc[StreamService → useSyncExternalStore]
      WS[WorkspaceProvider → AlertEvaluator, incidents, notifications]
      Toast[ToastProvider]
      UIState[UIContext → palette, guide]
      ReplaySvc[replayService]
      Export[exporters + csv/download]
      Notify[desktop notification opt-in]
    end

    subgraph Workers["Web Workers"]
      SW[stream.worker.ts]
      BW[benchmark.worker.ts]
    end

    subgraph Storage["Browser storage"]
      LS[(localStorage pulsegrid.preferences.v1)]
      IDB[(IndexedDB pulsegrid-local / kv)]
    end
  end

  UI --> Stores
  Stores --> Workers
  Stores --> Storage
  WS --> Notify
  Pages --> Charts
  Pages --> Virt
```

## 3. Event-processing flow

```mermaid
sequenceDiagram
  participant W as stream.worker
  participant E as SimulationEngine
  participant S as StreamService (main)
  participant R as React subscribers
  participant A as WorkspaceProvider (alert engine)

  Note over W,E: start(seed, rate, scenario, uiIntervalMs, sampleLimit)
  E-->>S: seed (instruments, services, 90 candle bars each)
  loop every 20 ms tick
    W->>E: step(dt)
    W->>E: generateEvents(admittedCount)
    Note right of W: credit += rate × dt; cap at 250 ms backlog; excess counted dropped
  end
  loop every publication interval
    W->>E: drainSamples(sampleLimit) + buildFrame()
    W->>S: snapshot (counters, rates, frame, sampled events)
    S->>S: merge candles, service history, live history; trim event ring
    S-->>R: notify once (useSyncExternalStore)
    S-->>A: subscriber callback
    A->>A: evaluate rules at snapshot.timestamp
    A-->>S: optional alert.triggered event injected
  end
```

### Simulation engine

`SimulationEngine` (`src/domain/simulation/engine.ts`) is pure TypeScript usable in a worker or on the main thread. It holds:

- 12 fictional instrument runtimes: price, previous close, day high/low/volume, 90-bar candle history, active 15-second candle and a 24-point sparkline.
- 7 service runtimes derived from shared `ScenarioEffects` (`trafficMult`, `cpuAdd`, `memoryAdd`, `latencyMult`, `errorMult`, failure service, volatility/volume multipliers, shock symbol). CPU feeds latency; latency and load feed queue depth; errors follow load and scenario error multipliers.
- Sample staging: priority buffer for warn/error/critical events (capacity `3 × sampleLimit`, excess evicts oldest and counts a drop) and a regular buffer sampled probabilistically.
- Deterministic RNG (Mulberry32 with Box–Muller normal variates). Same seed + call sequence reproduces identical frames and events; tested.

The scenario cycle lasts 60 seconds. Scenario switches reset scenario time and queue a `scenario.changed` event. An eight-scenario catalogue lives in `domain/catalog.ts`.

### Stream worker scheduling

- Ticker: `setInterval(tick, 20)`; `dt` from `performance.now()` capped at 250 ms.
- Event budget: `credit += rate × dtSec`; cap = `rate × 0.25 s`; excess beyond the cap counts as shed/dropped; integer events admitted per tick.
- Publication: when elapsed since last snapshot ≥ `uiIntervalMs`. Pause/resume/flush commands send immediate snapshots; rates for forced paused snapshots are zero.
- Transfer: worker posts plain structured-clone objects containing one compact snapshot and up to `sampleLimit` events. No `SharedArrayBuffer` requirement.

## 4. Worker communication contract

```ts
type StreamWorkerCommand =
  | { type: 'start'; seed; requestedRate; scenario; uiIntervalMs; sampleLimit; nowMs }
  | { type: 'configure'; requestedRate?; scenario?; uiIntervalMs?; sampleLimit? }
  | { type: 'pause' } | { type: 'resume' } | { type: 'flush' } | { type: 'stop' };

type StreamMessage =
  | { kind: 'seed'; seed: StreamSeed; timestamp }
  | { kind: 'snapshot'; seq; timestamp; running; requestedRate; rates; counters;
      sampleCount; bufferUtilization; frame: EngineFrame; events: StreamEvent[] }
  | { kind: 'error'; message };
```

Benchmark worker uses a separate message contract (`BenchmarkWorkerStart | BenchmarkWorkerStop` → `BenchmarkProgress | result | error`). It is loaded only by Performance Laboratory and can be terminated independently.

## 5. Stream lifecycle

```mermaid
stateDiagram-v2
  [*] --> connecting: worker spawn
  connecting --> live: first snapshot (running=true)
  live --> paused: pause command / topbar / palette
  paused --> live: resume command
  live --> error: worker error / malformed message
  error --> connecting: Restart worker
  live --> external: connect user WebSocket (synthetic worker paused)
  external --> paused: UI pause (bounded queue keeps latest, counts drops)
  paused --> external: resume
  external --> live: disconnect & resume simulation (if previously running)
  external --> paused: disconnect (if previously paused)
```

External WebSocket handling (`services/stream/externalClient.ts`, `StreamService`):

- URL validation only `ws://`/`wss://`, no credentials, ≤512 chars.
- Event normalisation accepts optional source/category/type/timestamp/value/payload; requires `entity` and a valid `severity`. Invalid frames increment `invalidMessages` and are ignored.
- Reconnect uses exponential backoff (500 ms × 2^(attempt−1), capped at 8 s) with ±20% jitter, configurable retries 0–10; reconnect exhaustion enters `error`.
- Valid events enter a 2,000-capacity drop-oldest `BoundedQueue`, flushed to the store every 100 ms. Dropped events increment `appDropped`. The standard browser WebSocket API provides no transport backpressure; this queue is application-level only.

## 6. Rendering lifecycle

- **Stream snapshot → React**: `StreamService.emit()` notifies `useSyncExternalStore`; React renders snapshot consumers once per publication. High-frequency data is never placed in component state.
- **MarketChart**: stable chart instance keyed by symbol/presentation; mount creates chart and series without data; a data effect calls `setData` once when the chart has no last bar, then `series.update()` for subsequent ticks when the bar timestamp is equal (replace) or newer (append). Cleanup calls `chart.remove()`. `ResizeObserver` is handled by Lightweight Charts `autoSize`.
- **EChart wrapper**: one `echarts.init` per container, `ResizeObserver` → `chart.resize()`, `setOption(option, { notMerge: true })` on option change, `dispose()` on unmount. ECharts modules are tree-shaken (`LineChart`, `BarChart`, `PieChart`, `Grid`, `Tooltip`, `Legend`, `CanvasRenderer`).
- **Stream Explorer table**: TanStack Virtual computes visible row indices; rows are absolutely positioned within a spacer sized to total count. Column visibility and widths are component state; resizing uses pointer events with min/max bounds. Only O(viewport) rows are in the DOM.
- **Charts in Performance Lab** render after a run from recorded samples (max 240), avoiding per-tick chart work during the benchmark.

## 7. Data storage architecture

| Store | Location | Contents | Cap / policy |
| --- | --- | --- | --- |
| Preferences | `localStorage` key `pulsegrid.preferences.v1` | theme, accent, density, sidebar, landing, time range, UI interval, buffer size, chart options, notifications, watchlist, portfolio, dashboard layout, saved filters, stream rate/scenario, guide dismissal | Validated by strict Zod schema; corrupt data falls back to defaults |
| Workspace | IndexedDB `pulsegrid-local` → store `kv`, key `pulsegrid.workspace.v1` | alert rules, alerts, incidents, notifications | 100 rules, 300 alerts, 200 incidents, 150 notifications; saved immediately on mutation |
| Benchmark history | IndexedDB key `pulsegrid.benchmarks.v1` | up to 40 measured runs with samples | oldest dropped beyond 40 |
| Imported replays | IndexedDB keys `pulsegrid.replay.imported.<id>` | validated replay recordings | 1,200 frames / 50k events / 12 MB file limits |
| Runtime stream | Memory only | candles ≤140/symbol, service history ≤240, live aggregate ≤300, events 1,000–8,000 | ring/trim on every write |

IndexedDB errors never crash the UI: reads return `undefined`, writes return `false`, and workspace writes surface a storage warning banner.

## 8. Alert evaluation flow

```mermaid
flowchart LR
  Snap[Snapshot] --> Metric[readAlertMetric rule + frame]
  Metric --> Eval[AlertEvaluator.evaluate rule, value, now]
  Eval -->|condition + outside cooldown| Fire[Build AlertRecord]
  Fire --> Store[Prepend alert, update rule.lastTriggeredAt]
  Fire --> Notif[In-app notification + toast]
  Fire --> Event[Inject alert.triggered event into Stream Explorer]
  Fire --> Desktop{Desktop enabled & severity met & permission granted?}
  Desktop -->|yes| OS[Browser Notification]
  Fire --> Inc{autoIncident & no open/recent incident for rule?}
  Inc -->|yes| Incident[createIncidentFromAlert]
```

- Operators: `gt`, `lt`, `eq` (±0.001), `changePct` (absolute % change vs oldest sample within window), `gtForDuration` (continuous timer; resets when value falls below threshold).
- Global metrics use request-weighted averages for CPU, memory, latency, error rate and availability; network is summed; queue depth uses the hottest service.
- Cooldown is enforced using per-rule `lastTriggeredAt` and evaluator runtime state. Editing or re-enabling a rule resets evaluator runtime state.
- Auto-incident dedupe skips creation if a non-resolved incident for that rule exists, or a resolved one was created within the last 10 minutes.
- Incident lifecycle transitions: Investigating → Identified/Resolved; Identified → Investigating/Monitoring/Resolved; Monitoring → Identified/Resolved; Resolved → Investigating (reopen). Invalid transitions are rejected by both domain and UI.

## 9. Replay architecture

```mermaid
flowchart LR
  Cat[8 scenario definitions] --> Rec[buildReplayRecording Seed + 300 frames]
  Rec -->|Export| JSON[compact pulsegrid.replay JSON]
  JSON -->|Import ≤12 MB| Val[validateReplayRecording]
  Val --> IDB[(IndexedDB imported)]
  Rec --> Cache[in-memory cache]
  IDB --> Cache
  Cache --> Player[rAF virtual clock + frameIndexAt]
  Player --> Views[Player UI · aggregate chart · service snapshot · virtualised events]
```

- Frames are 200 ms apart; each step calls `engine.advance(0.2, 160)` at a nominal 800 events/sec, capturing quotes, candles, services, aggregate, sampled events and delta counters.
- Playback never calls the engine. A `requestAnimationFrame` loop advances a virtual clock by `realDelta × speed`, clamps at `durationMs`, and selects frames via binary search. Scrubber seeks set the clock directly and restart the loop via a seek token.
- Replay state is local to `ReplayPage` and never mixed into `StreamService`; the live synthetic worker continues independently.

## 10. Benchmark architecture

- `benchmark.worker.ts` runs an 8 ms ticker, accumulates event credit capped at 250 ms of requested work, sheds excess into `dropped`, writes xorshift values into a typed-array queue (validate/admit), loops through validation/normalisation/ring buffer/latest-by-key/window aggregation, and emits progress snapshots every publication interval.
- Processing time is measured per tick with `performance.now()` and amortised over 1,024-event windows to mitigate the browser's ~100 µs timer quantisation. Percentiles are R-7 over the window ring buffer.
- On completion or `stop`, the worker posts its counters/rates; the main-thread hook stops its rAF/long-task observers and builds the persisted `BenchmarkRunResult`.
- Naive mode runs on the main thread: per-event object allocation, bounded array inbox with drop-oldest overflow, and a React state setter call per event (React batches within each 16 ms timer tick). Latency is amortised over 256-event windows; event-to-display is explicitly a processing-time proxy.
- Event-to-display in optimised mode uses `performance.timeOrigin + performance.now()` from the worker compared with the main-thread handler time, avoiding the differing `performance.now()` zero points between worker and window.

## 11. Component architecture

- `components/ui/Primitives.tsx`: `BrandMark`, `Button`, `IconButton`, `Panel`, `Badge`, `SeverityBadge`, `HealthBadge`, `Segmented`, `Switch`, `MetricCard`, `EmptyState`, `ErrorState`, `ProgressBar`, `LiveStatusPill`.
- `components/ui/Overlays.tsx`: `Modal`, `SideDrawer`, `ConfirmDialog` built on native `<dialog>` for focus containment, Escape handling and focus restoration.
- `components/layout/`: persistent sidebar (collapsible, tooltips), topbar (stream status, pause/resume, notification bell, theme toggle, settings), mobile bottom nav + More drawer.
- Feature pages are lazy-loaded by route (`React.lazy`) to keep initial JS/CSS focused. Each feature owns its CSS.
- Providers order: `BrowserRouter → PreferencesProvider → ToastProvider → StreamProvider → WorkspaceProvider → UIProvider → App`.
