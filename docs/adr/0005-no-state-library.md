# ADR 0005 — React built-ins and a thin external store; no state library

**Status:** Accepted · 2026-12-25

## Context
PulseGrid has several kinds of state: ephemeral UI (palette, dialogs, filters), persisted workspace preferences, workspace entities (alerts/rules/incidents/notifications), and high-frequency telemetry snapshots. A single global store would couple unrelated lifecycles; per-event telemetry state inside React would recreate the render-flood problem.

## Decision
- `StreamService` class as the high-frequency external store, subscribed via `useSyncExternalStore`; stable instance held in `useState`.
- Focused React contexts: `PreferencesProvider`, `ToastProvider`, `WorkspaceProvider`, `UIProvider`.
- `WorkspaceProvider` subscribes to `StreamService` imperatively and evaluates alert rules per unique snapshot sequence; it commits workspace state through a ref-backed helper so rapid actions never read stale state.
- No Zustand, Redux, MobX, Jotai or RxJS dependency.

## Alternatives considered
- Zustand/Redux for all state (rejected: adds dependency; still need worker/snapshot architecture for high-frequency data).
- RxJS stream composition (rejected: not needed for two simple worker sources; adds bundle and conceptual overhead).
- Putting all events in React state (rejected: causes jank and unbounded renders).

## Reasoning
Each state category uses the smallest React-native mechanism that fits its update frequency and persistence lifecycle. The non-trivial part is scheduling and buffering, which lives in the worker/service, not in a store library.

## Trade-offs
- Several focused contexts to understand instead of one global store; provider order matters and is documented.
- Manual `useSyncExternalStore` subscription requires discipline (stable subscribe/getSnapshot, immutable state replacements); covered by E2E flows and provider tests.
