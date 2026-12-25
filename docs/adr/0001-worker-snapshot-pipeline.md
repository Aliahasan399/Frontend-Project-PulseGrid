# ADR 0001 — Worker-owned processing with snapshot publication

**Status:** Accepted · 2026-12-25

## Context
PulseGrid targets up to 100,000 synthetic events/sec. Updating React state per event would flood reconciliation, block input and make charts lag. Browsers are single-threaded on the main thread; a dedicated Worker is available in every supported modern browser.

## Decision
Generate, validate, normalise and aggregate events inside `stream.worker.ts`. Publish one compact snapshot (quotes, candles, services, aggregates, bounded event sample) at a configurable 50–500 ms interval to `StreamService`, consumed through `useSyncExternalStore`. Alert rules evaluate per snapshot on the main thread. The Performance Lab uses a separate `benchmark.worker.ts`.

## Alternatives considered
- React state per event (rejected: unbounded render work).
- RxJS stream composition on the main thread (rejected: still main-thread work; adds a dependency without solving scheduling).
- SharedArrayBuffer ring shared between worker/window (rejected as mandatory requirement: needs cross-origin isolation headers, incompatible with ordinary static hosting).

## Reasoning
Bounded snapshot cadence keeps rendering responsive while worker counters stay honest. Separate benchmark worker can be terminated independently of the live stream.

## Trade-offs
- Stream Explorer receives a sample, not every raw event.
- Main thread sees telemetry at snapshot cadence, not per-event; alert sustained timers have snapshot-resolution.
- Protocol messages are structured-clone copies, not zero-copy shared memory.
