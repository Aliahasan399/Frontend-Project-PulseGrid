# PulseGrid — Technical Interview Q&A (30 questions)

Each answer follows: **concept → in PulseGrid → evidence → trade-off.** Line references are to files in this repository at the time of writing.

---

## React

### 1. How does `useSyncExternalStore` work, and how does PulseGrid use it?
It subscribes to an external store with a `subscribe` callback and a `getSnapshot` function; React reads the snapshot during render and re-renders the component when `subscribe`'s listener fires and the snapshot reference changes. In PulseGrid, `StreamService` (`src/services/stream/streamService.ts`) is the store: `subscribe` and `getSnapshot` are stable arrow properties, and `handleWorkerMessage` replaces `this.state` with a new object once per snapshot. `useStream()` in `src/stores/StreamProvider.tsx` calls `useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot)`. Trade-off: every snapshot consumer re-renders at snapshot cadence, so the service only updates state when a snapshot actually arrives and keeps `emit` to one call per snapshot.

### 2. Why not update React state for every incoming event?
At 1,000–100,000 events/sec, one state update per event means the same number of reconciliations and commits, saturating the main thread and delaying input/paint. The worker (`src/workers/stream.worker.ts`) aggregates events and posts one compact snapshot per publication interval (default 200 ms, configurable 50–500 ms). The only per-event React updates in the whole app are in **naive benchmark mode** (`useBenchmarkLab.ts`), which is deliberately capped at 2,000/s to show why that approach doesn’t scale. Trade-off: the UI sees telemetry at snapshot cadence, not per-event.

### 3. What causes re-renders in PulseGrid, and how are they controlled?
Causes: snapshot updates from `StreamService` (through `useSyncExternalStore`), workspace changes in `WorkspaceProvider` (alert fired, incident edited, notification read), preferences changes, local component state (filters, dialogs, virtual clock). Controls: high-frequency data is kept out of component state; charts use stable instances and incremental updates; tables virtualise; `WorkspaceProvider` stores the current workspace in a ref and commits atomically so event handlers don’t read stale React state. Trade-off: `useSyncExternalStore` notifies all subscribers, so snapshot-cadence re-renders of the shell are expected and acceptable at 5 Hz default.

### 4. When is memoization useful here, and when is it not?
Useful: stable callbacks/objects passed into heavy children, chart option objects built with `useMemo` (e.g. `CommandCenterPage` pulse/network options, `PerformanceLabPage` throughput/latency options), `useMemo` for filtered event lists in `StreamExplorerPage`. Not relied on as an architecture: we do not wrap every handler in `useCallback`; the worker/snapshot boundary is what actually limits update frequency. One place where memoization was intentionally removed: the Markets comparison option, because it reads live candle books from `StreamService` and React Compiler flagged the dependency. Trade-off: fewer memo dependencies to keep correct; recomputing a small option object is cheaper than stale memo bugs.

### 5. How does PulseGrid avoid stale data in event handlers and async flows?
`WorkspaceProvider` keeps `workspaceRef` in sync inside `commit(next)` and every mutation reads from that ref, so two clicks in one tick cannot overwrite each other. `AlertEvaluator` state is keyed per rule id and reset when a rule is edited. `ReplayPage` keeps the playback clock in `elapsedRef` plus a seek token so changing speed or scrubbing restarts the rAF loop from the correct base. `MarketsPage` initialises the portfolio modal form synchronously in `openPositionModal` instead of in a `useEffect`, removing a race that WebKit exposed. Trade-off: a few refs to maintain, but no stale closures.

### 6. How are subscriptions and resources cleaned up?
`StreamService.dispose()` clears timers, closes external WebSocket state and posts `stop` then terminates the worker. `StreamProvider` calls `service.start()` and returns `dispose` from its effect; `dispose` doesn’t clear listeners so the same instance survives React StrictMode’s double effect. `WorkspaceProvider` returns the `streamService.subscribe` unsubscribe. `EChart` disconnects its `ResizeObserver` and calls `chart.dispose()`; `MarketChart` calls `chart.remove()`. `useBenchmarkLab` disconnects PerformanceObserver, cancels rAF and terminates the benchmark worker on completion, stop, error and unmount. `ExternalStreamClient` clears retry timers and nulls socket handlers before closing.

### 7. How does the command palette handle keyboard and focus?
`CommandPalette.tsx` uses a native `<dialog>` with `showModal()`, so focus trapping and focus restoration come from the browser. It implements combobox/listbox semantics (`aria-activedescendant`, `role="option"`, `aria-selected`), ArrowUp/ArrowDown navigation, Enter to run, Escape to close, `Ctrl/Cmd+K` and `/` global shortcuts, and `>` prefix for commands. Trade-off: native dialog behaviour differs slightly across browsers (e.g., WebKit Tab order excludes links by default), which we document and test.

### 8. How do modals and drawers work accessibly?
`components/ui/Overlays.tsx` wraps native `<dialog>` for `Modal`, `SideDrawer` and `ConfirmDialog`. `showModal()` supplies modal focus containment and Escape; `onCancel` calls `onClose`; the title is wired with `aria-labelledby`; body overflow is locked while open. `ConfirmDialog` runs the confirm callback then closes. Trade-off: we rely on the browser’s dialog implementation rather than a JS focus-trap library.

---

## TypeScript

### 9. Why strict TypeScript, and what does the config enforce?
`tsconfig.json` enables `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `noFallthroughCasesInSwitch`. ESLint forbids `any` (`@typescript-eslint/no-explicit-any: error`). This catches array indexing that may be undefined (e.g. candle arrays), forces type-only imports, and prevents dead parameters. The one cast-heavy area is ECharts option typing (`EChartsCoreOption`) and test-only typing in `playwright` evaluate callbacks. Trade-off: occasional non-null assertions where the domain guarantees existence, which is visible during review.

### 10. How is the domain modelled in types?
`src/domain/types.ts` defines instruments, quotes, candles (`Candle`, `CandleUpdate`), services, `EngineFrame`, `StreamEvent` with `EventSource`/`EventCategory`/`EventType`/`Severity` unions, alert rules/records, incident lifecycle types, replay recordings, benchmark samples/results and preferences. Worker commands and messages are explicit unions (`StreamWorkerCommand`, `StreamMessage`, `BenchmarkWorkerCommand`, `BenchmarkWorkerMessage`). Pure domain modules (`simulation/engine.ts`, `alerts/evaluator.ts`, `incidents/lifecycle.ts`) use these types with no React or browser dependencies, so they are unit-testable in Node.

### 11. Where do discriminated unions help?
Worker messages: `StreamMessage` is `seed | snapshot | error`, narrowed by `kind` in `StreamService.handleWorkerMessage`. `StreamWorkerCommand` is narrowed by `type` in `stream.worker.ts`. `BenchmarkWorkerMessage` uses `kind: 'progress' | 'result' | 'error'`. This guarantees exhaustive handling and prevents reading snapshot fields from an error message. Trade-off: verbose message definitions, paid back by compiler-checked worker contracts.

### 12. How are untrusted messages validated?
Two boundaries: (1) **External WebSocket** — `parseExternalEvent` in `services/stream/externalClient.ts` checks plain object, non-empty `entity`, valid `severity`, known `source`/`category`/`type` (falling back safely), finite timestamp (seconds or ms or ISO), finite numeric value, bounded strings, primitive-only payload with max 20 keys and 200-char values; invalid frames return `null` and increment `invalidMessages`. URLs pass `validateWebSocketUrl`: only `ws:`/`wss:`, no embedded credentials, ≤512 chars. (2) **Imported files** — preferences use a strict Zod schema (`preferencesSchema`), alert rules use `validateImportedAlertRule`, replays use `validateReplayRecording` (version, name, scenario, frameMs range, ≥2 frames, ≤1,200 frames, ordered timestamps, ≤50,000 retained events, required frame fields, per-frame event cap), plus byte limits (8 MB default, 12 MB for replay, 1 MB preferences) and confirmation before replacing preferences.

### 13. Where does Zod help?
`services/storage/preferences.ts`: `preferencesSchema` validates every stored or imported preference field (theme/accent enums, allowed UI intervals and buffer sizes, instrument symbol enum, unique portfolio symbols, unique dashboard widgets, landing pages, saved filter enums). `parseStoredPreferences` falls back to defaults on corrupt or invalid data, so a hand-edited localStorage cannot crash the app. Zod is not used on hot event paths (external events use the lightweight hand-written validator for speed). Trade-off: two validation styles, chosen by frequency and trust level.

---

## Browser concurrency

### 14. What are Web Workers and how does PulseGrid communicate with them?
Workers are background JS threads with no DOM access, communicating by structured-clone messages. `new Worker(new URL('../../workers/stream.worker.ts', import.meta.url), { type: 'module' })` lets Vite bundle the worker as an ES module chunk. Commands: `start`, `configure`, `pause`, `resume`, `flush`, `stop`. The worker posts `seed`, `snapshot` (rates, counters, frame, sampled events) and `error`. A second worker runs benchmarks. Main thread owns all rendering and state publication.

### 15. What are transferable objects and why doesn’t PulseGrid rely on them?
Transferable objects (e.g. `ArrayBuffer`) are moved rather than copied when posted with a transfer list, zero-copy. PulseGrid deliberately does not depend on `SharedArrayBuffer` (needs cross-origin isolation headers) and posts compact plain objects; snapshots are small (quotes, candles, services, aggregates, ~20 events). The typed-array buffers (`NumericRingBuffer` over `Float64Array`) are used inside the worker to avoid per-sample allocation and keep numeric history compact; copying one small snapshot per publication interval is negligible. Trade-off: slightly more copying than a transferable ring buffer, in exchange for simple static hosting compatibility.

### 16. What are the limitations of Workers?
No DOM access; message copies; startup cost; a crashed worker must be detected and restarted; timers in background tabs may be throttled; `performance.now()` zero differs between worker and window (this caused a real bug: comparing worker publish time with window time produced seconds-long latency; fixed by using `performance.timeOrigin + performance.now()` on both sides). PulseGrid handles worker errors with `onerror`/`onmessageerror`, shows an error banner and a Restart worker button.

### 17. Why should UI work stay on the main thread?
DOM and Canvas access, events and paint only exist on the main thread. PulseGrid puts generation, validation, aggregation, ring buffers and benchmark processing in workers, and keeps React rendering, chart updates, alert evaluation (which needs latest UI-visible rules) and interaction on the main thread. The rule: heavy computation leaves; rendering and user interaction stay.

---

## Real-time architecture

### 18. Walk through the event-processing pipeline.
20 ms tick: `engine.step(dt)` advances scenario progress, services, candles and shock drift; `credit += requestedRate * dtSec` capped at 250 ms of work; `generateEvents(floor(credit))` admits integer events and increments `generated` and `processed`; events are routed into a priority queue (warn/error/critical, capacity 3× sample limit, oldest evicted and counted as dropped) or probabilistically sampled into a regular buffer. Every `uiIntervalMs`, the worker drains up to `sampleLimit` events (priority first, sorted by timestamp), builds a frame (12 quotes with sparklines, current candles, 7 service snapshots, weighted aggregates) and posts a snapshot with rates computed as deltas over actual elapsed time. `StreamService` merges candles into per-symbol books (≤140), appends service history (≤240) and live aggregates (≤300), appends events to the bounded buffer and calls listeners once.

### 19. What is event batching, and where does PulseGrid batch?
Batching combines many small updates into fewer, larger ones. PulseGrid batches at two levels: (1) worker-side aggregation — every event updates aggregate/ring buffers, but only one snapshot message is sent per publication interval; (2) React-side — one `setState` in `StreamService` per snapshot triggers a single render pass. Coalesced events are reported as `processed − aggregate snapshots`. Trade-off: latency to the UI equals up to one publication interval; that is a deliberate knob (50–500 ms).

### 20. What is backpressure, and how does PulseGrid handle it?
Backpressure is feedback that slows a producer when a consumer is overwhelmed. Standard browser WebSockets expose no transport-level receive backpressure, so a fast sender can still flood the tab. PulseGrid’s protections are application-level: worker backlog capped at 250 ms of requested work (excess counted as dropped); external WebSocket events enter a 2,000-capacity drop-oldest `BoundedQueue` flushed every 100 ms (drops counted as `appDropped`); priority sample buffer evicts oldest and counts drops; benchmark inbox capacity is user-selectable (4,096–65,536) and per-tick intake beyond capacity is dropped and counted. We never claim this slows the remote sender.

### 21. Why are bounded queues necessary, and when is dropping acceptable?
Unbounded queues grow memory and latency until the tab stalls or crashes; under sustained overload they also hide the problem. Bounded queues make the failure mode explicit and visible. Dropping the oldest price/telemetry sample for display is acceptable because aggregates keep the full picture and newer data is more useful; dropping alert/incident state is not acceptable, so alerts and incidents are persisted separately in IndexedDB and never pass through the sample queue. Different data types get different policies: drop-oldest for external display events, evict-oldest-with-counter for priority samples, ring overwrite for numeric history, retention caps for persisted lists.

### 22. How does the alert engine avoid duplicate or noisy alerts?
`AlertEvaluator` (`domain/alerts/evaluator.ts`) evaluates enabled rules per snapshot on the main thread: `gt`, `lt`, `eq` (±0.001), `changePct` (absolute % change vs oldest sample in window), `gtForDuration` (continuous timer that resets below threshold). Each rule has a cooldown in seconds; `lastTriggeredAt` is updated when it fires and persisted on the rule. `WorkspaceProvider` subscribes to `StreamService`, dedupes by snapshot `seq`, creates an `AlertRecord`, an alert-engine event injected into Stream Explorer, an in-app notification and toast, optional desktop notification (only if the user enabled it and permission is granted), and optionally an incident — skipped if a non-resolved incident exists for that rule or a resolved one was created in the last 10 minutes. Editing or toggling a rule resets evaluator runtime state.

---

## Performance

### 23. What is DOM virtualisation?
Rendering only the rows in or near the viewport instead of all rows. `StreamExplorerPage` uses `useVirtualizer` with fixed row height (32/38 px by density), 14 overscan and a scroll container; rows are absolutely positioned via `translateY`, inside a spacer sized to total count. The sticky header stays outside the virtual list. Replay events use the same approach (10 overscan). In production verification, Stream Explorer rendered about 26–27 DOM rows for thousands of retained events. Trade-off: fixed row height, no dynamic row measuring.

### 24. How do typed arrays and circular buffers help?
`NumericRingBuffer` (`domain/buffers/ringBuffer.ts`) stores numbers in a preallocated `Float64Array` of fixed capacity with a write index, length and running sum. Push is O(1) and allocation-free; when full it overwrites the oldest value and adjusts the sum; percentiles copy and sort a small window. In the benchmark worker it holds processed values and amortised latency windows; in naive mode it holds latency windows. Trade-off: fixed capacity and no per-sample metadata; history older than capacity is intentionally lost.

### 25. How are chart updates controlled?
Market chart: `MarketChart.tsx` creates one Lightweight Charts instance and price/volume series per symbol/presentation (keyed by symbol, theme, accent, chart type, grid). The first data effect calls `setData` once; later snapshots call `series.update()` only when the active bar timestamp equals the last bar (replace) or is newer (append). ECharts wrapper `EChart.tsx` initialises one instance, observes resize with `ResizeObserver` and calls `setOption(option, { notMerge: true })`. Both dispose on unmount. Trade-off: two libraries and two theme/option mappings; both render to Canvas.

### 26. How would you detect memory growth, and what are the limits?
In-app: the benchmark reports Chromium’s `performance.memory` start/end/delta as an estimate, labelled “Unavailable” elsewhere, and we treat noisy/negative values honestly. By design, growth is bounded: fixed-capacity buffers and retention caps (events 1,000–8,000; candles 140; service history 240; live aggregates 300; benchmark history 40; replay ≤1,200 frames/50k events). Operationally you would run a 30–60 minute soak in Chrome DevTools Memory (heap snapshots, allocation timeline) comparing retained size over time. We have not run a multi-hour soak test; that is listed as future work.

### 27. What makes benchmark results trustworthy, and why can processing throughput differ from rendering throughput?
Trustworthy results: every number is measured in the user’s browser, not hard-coded; requested rate is kept separate from generated/received/processed/aggregated; percentiles are R-7 over real samples; raw samples, environment, user agent and run notes are stored; historical runs are preserved separately; a second strategy (naive) is measured with the same harness; limitations (timer quantisation, headless rAF cadence, heap noise, lightweight workload) are documented. Processing throughput differs from rendering throughput because events are coalesced into snapshots: the worker may process ~99,900 events/sec while the UI receives ~9.6 aggregate snapshots/sec and renders ~26 DOM rows. Requested 100k/sec is not “100k React updates per second”.

---

## Browser APIs

### 28. What are WebSocket limitations, and how does PulseGrid’s optional external source work?
Browser WebSocket has no receive backpressure, no custom headers, limited error detail (only an error event followed by close), and mixed-content rules (wss on HTTPS pages). PulseGrid’s `ExternalStreamClient` validates `ws://`/`wss://` URLs (rejects credentials), opens the socket only on user action, normalises messages, counts invalid frames, reconnects with exponential backoff (500 ms × 2^(attempt−1), capped 8 s, ±20% jitter, configurable retries 0–10) and lets the user disconnect to resume the synthetic stream. Valid events enter a bounded 2,000-event queue flushed every 100 ms. No public relay is bundled and no live relay was tested.

### 29. What is IndexedDB, how is it used, and what are the storage limitations?
IndexedDB is an asynchronous, transactional browser object store. `services/storage/db.ts` wraps open/upgrade and get/set/delete/keys over database `pulsegrid-local`, store `kv`. `WorkspaceProvider` persists workspace mutations immediately; benchmark history is stored as an array of up to 40 runs; imported replays are stored per id. Errors are caught, logged with `console.warn`, reads return undefined and writes return false; Settings shows a storage warning banner. Limitations: origin-scoped, cleared with site data, no cross-device sync, private modes/quotas can reject writes, and localStorage is synchronous and small (preferences only).

### 30. How do `requestAnimationFrame`, downloads and notifications work here?
`requestAnimationFrame` runs callbacks before the next repaint; the benchmark counts callbacks to report rAF cadence (approximation, not paint time) and Replay uses it to advance a virtual playback clock by real delta × speed. Downloads: `utils/download.ts` creates a `Blob`, an object URL and a temporary `<a download>`; CSV exports pass through `csvCell` which prefixes formula-leading strings with `'` and quotes delimiters/newlines. Notifications: `services/notifications/desktop.ts` calls `Notification.requestPermission()` only from the user toggling “Desktop notifications” in Alert Center, never at startup; `showDesktopNotification` checks permission and uses a local icon path derived from `BASE_URL`.

---

## Architecture and product (hard questions)

### 31. Why frontend-only? What are the limitations?
It demonstrates browser concurrency, bounded memory, rendering budget and measurement without needing infrastructure, and is instantly usable offline. Limitations: no real market/infrastructure data, no cross-device sync, no server-side alert delivery, data loss when site data is cleared, and no true transport backpressure. With real data, I would introduce a backend ingestion/aggregation service, a streaming transport (WebSocket/SSE) with server-side pacing, auth and server-persisted alerts; the frontend pipeline could still consume snapshots from that stream.

### 32. How do you handle failures?
Worker error → topbar banner + Restart worker. External WebSocket errors/retries → status and counters in the banner. IndexedDB failure → storage warning banner, app continues in memory. Import validation → inline errors and toast, no state changed. Invalid external frames → counted and ignored. Charts have empty states; `ErrorState` exists for the stream worker. No fake success states.

### 33. “Is 100,000 events/sec actually useful if the UI can’t render that many?”
No — and PulseGrid never claims it renders 100k updates/sec. The 100k number is the requested synthetic ingestion target for the worker’s lightweight processing loop. The UI shows the bounded sample and ~9.6 aggregated snapshots/sec. The value is showing where the pipeline saturates and how counters behave, not implying a 100k-row render.

### 34. “Why Workers instead of just React batching?”
React batching groups updates within a tick, but generation, validation and aggregation would still run on the main thread and compete with input and paint. Workers isolate that work entirely; React only renders snapshots. In naive benchmark mode we measure the main-thread alternative directly.

### 35. “How do you know the browser did not drop messages?”
We don’t claim transport-level guarantees. Worker messages are structured-clone and not observable as “lost” unless the worker errors. At the application level, every place that discards work increments a counter: backlog shed beyond 250 ms credit, inbox overflow, priority eviction, external queue overflow, invalid external frames. The UI exposes these counters rather than hiding them.

### 36. “How do you prevent stale snapshots or out-of-order updates?”
`StreamService` ignores messages from a worker instance it no longer owns (`if (this.worker !== worker) return`). Snapshots carry an incrementing `seq`; `WorkspaceProvider` evaluates alerts only once per new `seq`. When external mode starts, synthetic worker messages are ignored while `source === 'external'`. Replay keeps its own clock and frames separate from the live stream.

### 37. “Why would an external store be preferable here?”
Because high-frequency data is not component state. An external store gives explicit subscribe/getSnapshot semantics, allows imperative worker and alert subscriptions outside React, avoids putting 5,000 events into React state, and is the intended pattern for external data sources (`useSyncExternalStore`). Contexts remain for low-frequency preferences and workspace entities.

### 38. “How does the benchmark avoid measuring only synthetic worker execution?”
It doesn’t fully — and we say so. It measures the worker’s synthetic processing plus publish→handler hand-off on the main thread, rAF cadence, long tasks and optional heap delta. It does not parse realistic JSON payloads or measure network or paint. That is documented as a limitation; heavier payload tests are future work.

### 39. “What did you sacrifice to get this architecture?”
Per-event fidelity on the main thread (samples, snapshot cadence), some completeness (dropped/evicted events under overload), simplicity (two chart libraries, worker lifecycle, explicit contracts) and a certain amount of bundle size (ECharts shared chunk ~549 kB minified / 186 kB gzip).

### 40. “What is the weakest part of your project?”
Honestly: the benchmark is a synthetic micro-workload, and the Lighthouse evidence is limited (dev-mode cold load; production Pages lacks response headers; mobile throttled numbers from the dev server are not representative). Secondary weaknesses: no live external WebSocket verification, no long soak test, no native Safari or screen-reader session, and charts are visual rather than tabular. Each is listed with a concrete next step in `docs/LIMITATIONS.md`.
