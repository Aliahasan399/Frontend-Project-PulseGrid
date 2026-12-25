# ADR 0004 — Local-first storage with validated, bounded imports

**Status:** Accepted · 2026-12-25

## Context
The product must be frontend-only and immediately usable without accounts, servers or API keys, yet persist user preferences, alerts, incidents, notifications, benchmarks and imported replays. Imported files and external WebSocket frames are untrusted input. Browser storage can fail (quota, private modes).

## Decision
- Preferences in `localStorage` key `pulsegrid.preferences.v1`, validated by a strict Zod schema; root dataset attributes applied before paint by a small inline script.
- Workspace data, benchmark history and imported replays in IndexedDB `pulsegrid-local` → `kv`; workspace mutations persist immediately to preserve ordering within IndexedDB transactions.
- Imports validated (Zod for preferences/rules; structural validator for replays) with byte/frame/event caps and explicit confirmation before replacing preferences.
- CSV formula-injection neutralisation in `csvCell`.
- Storage failures degrade gracefully to session state and surface warnings.

## Alternatives considered
- Server database/auth (explicitly out of scope; adds cost, privacy obligations and mandatory network dependency).
- localStorage for everything (size limits, synchronous main-thread writes, poor for history).
- Trusting imported JSON (unsafe and brittle).

## Reasoning
Matches local-first product constraints, keeps data private to the browser origin and demonstrates practical browser persistence and input validation.

## Trade-offs
- No cross-device sync; clearing site data deletes workspace history.
- Immediately saving each workspace mutation adds small async IndexedDB writes on alert/incident actions (infrequent, acceptable).
- Replay imports are JSON recordings (multi-MB) rather than arbitrary media files.
