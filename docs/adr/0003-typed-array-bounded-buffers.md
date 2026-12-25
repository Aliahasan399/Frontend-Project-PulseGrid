# ADR 0003 — Bounded buffers over unbounded arrays

**Status:** Accepted · 2026-12-25

## Context
A monitoring workspace running for hours accumulates telemetry, events and history. Unbounded arrays create memory growth, GC pauses and eventual tab crashes. High-frequency numeric paths also benefit from contiguous storage without per-sample allocation.

## Decision
- `NumericRingBuffer` backed by `Float64Array` (capacity, write index, count, running sum, chronological access, R-7 percentiles).
- `BoundedQueue<T>` with explicit `drop-oldest` / `drop-newest` overflow policy.
- UI retention caps: events 1,000–8,000; service history 240; candles 140; live aggregates 300; benchmark samples 240; benchmark history 40.
- Benchmark worker backlog capped at 250 ms of requested work; excess is shed and counted. Priority sample overflow evicts oldest and counts dropped.

## Alternatives considered
- Plain arrays with periodic `slice` (simpler, but allocation/GC churn on hot numeric paths and easy to forget caps).
- IndexedDB as primary hot storage (too slow for 5–50 Hz updates; not needed for ephemeral telemetry).
- SharedArrayBuffer ring (cross-origin isolation requirement).

## Reasoning
Fixed capacity makes memory a design property, not an operational surprise. Counters make loss visible instead of silent.

## Trade-offs
- Old data is intentionally discarded; users cannot inspect history older than retention limits.
- Drop policy can lose events under overload; dropped counters expose this honestly.
