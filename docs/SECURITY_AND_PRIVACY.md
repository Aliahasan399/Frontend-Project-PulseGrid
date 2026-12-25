# Security & Privacy Review

Scope inspected: all first-party source under `src/`, build configuration, `index.html`, dependency list, exported files, browser storage use, optional WebSocket adapter and desktop notification helper. No third-party penetration test, SAST service or dependency CVE audit was performed.

## 1. Data flow and privacy posture

- **No backend, no telemetry, no analytics SDKs, no remote scripts, no CDN fonts.** All assets except user-supplied WebSocket connections are served from the built bundle. `@fontsource-variable/*` packages bundle fonts locally.
- **No secrets or credentials** exist in source, `.env` files, localStorage, IndexedDB or built assets. `.env*` is git-ignored.
- **Local-only persistence:** `pulsegrid.preferences.v1` in localStorage; IndexedDB database `pulsegrid-local`, object store `kv` for workspace, benchmark history and imported replays. All data stays under the app origin and can be reset from Settings. Clearing site data removes everything.
- **Synthetic data only:** no real financial account numbers, prices, user identities or infrastructure credentials are collected. On-call owner names are simulated personas stored with local incidents.
- **Desktop notifications:** `Notification.requestPermission()` is called only inside the user-initiated toggle handler in Alert Center, never at startup or during route load. Content is generated locally and passed only to the browser Notification API.

## 2. Injection and unsafe content

- React JSX text rendering only. Searches found no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write`, or unsanitised HTML insertion in `src/`.
- Event messages and imported strings are rendered as text nodes. Raw JSON is displayed inside `<pre>` as text.
- ECharts tooltips use ECharts' own DOM; values come from typed numeric series. ECharts formatter callbacks in this app build strings from numbers/known labels, not raw untrusted HTML. External WebSocket message strings are stored as data, never executed as formatter code or HTML.
- CSV injection: `csvCell` prefixes string values starting with `=`, `+`, `-`, `@`, tab or carriage return with `'`, then applies RFC-style quoting. Numeric negatives remain numeric. Covered by unit tests for formula prefixes, delimiters, quotes and newlines.
- Download filenames are sanitised (control characters and filesystem-reserved characters replaced, length capped).

## 3. Import validation and file limits

| Input | Validation | Size / structural limits |
| --- | --- | --- |
| Preferences JSON | Zod strict schema (`version: 1`, enums, integer bounds, unique dashboard widgets, unique portfolio symbols, known instrument symbols) | 1 MB read cap in Settings; confirmation before replacement; errors shown inline and as toast |
| Alert rule form | Zod-style validation helper + metric/scope compatibility checks | Name 3–64 chars, description ≤240, cooldown 0–86,400 s, duration ≤600,000 ms, window 1,000–3,600,000 ms |
| Replay JSON | `validateReplayRecording`: version, name, known scenario, frameMs 50–2000, finite seed/rate, ≥2 frames, ordered timestamps, required array/aggregate fields, per-frame events capped | 12 MB read cap, ≤1,200 frames, ≤50,000 retained events, ≤200 events kept per frame; builtin ids reassigned; imported flag set |
| External WebSocket URL | `validateWebSocketUrl`: only `ws:`/`wss:`, rejects `username`/`password`, max 512 chars | N/A |
| External WebSocket message | `parseExternalEvent`: object, non-empty entity, valid severity required; source/category/type normalised; timestamp finite/ISO; payload primitives only, 20 keys max, strings truncated | Invalid frames ignored and counted; valid frames enter 2,000-capacity drop-oldest queue flushed at 100 ms |

## 4. External WebSocket caveats

- Synthetic ingestion pauses while an external source is active; disconnecting resumes it.
- Reconnect uses 500 ms × 2^(attempt−1), ±20% jitter, max 8 s, attempts clamped 0–10. Errors show connection state and message.
- Browser WebSocket API exposes no transport-level backpressure. PulseGrid limits memory with an application queue and reports pending, invalid and app-dropped counts; it cannot slow the remote sender.
- Connecting to `ws://` from an HTTPS-hosted page may be blocked by browser mixed-content rules; `wss://` is recommended. No endpoint is contacted unless the operator enters and confirms one.
- No credentials are stored; URL credentials are rejected. A user could still enter a URL with sensitive query parameters, which would remain in React state for the session but is not intentionally persisted.

## 5. Storage failure handling

- localStorage save returns `{ok, error}`; Settings shows a critical banner when saving fails.
- IndexedDB open/read/write/delete errors are caught and logged with `console.warn`; reads return `undefined`, writes return `false`. WorkspaceProvider surfaces a storage warning banner and continues in memory.
- Quota/private-mode failures therefore degrade to session-only state rather than crashing.

## 6. Dependency and supply-chain notes

- 255+ packages resolved by pnpm with lockfile committed (`pnpm-lock.yaml`); pnpm supply-chain policy verification ran during install.
- Runtime dependencies are limited to React, React Router, ECharts core, Lightweight Charts, TanStack Virtual, lucide-react, Zod and two Fontsource packages. No runtime dependency requires a paid licence.
- `npm audit`/OSV scan was not part of the executed checks; run `pnpm audit` before public deployment.

## 7. Findings summary

| Area | Finding | Status |
| --- | --- | --- |
| XSS / unsafe HTML | None found in inspected first-party source | Good |
| CSV formula injection | Present risk for spreadsheet exports if unescaped | Mitigated + unit-tested |
| Import DoS / malformed data | Unvalidated JSON could crash or bloat state | Mitigated with Zod/structural validation, caps and confirmation |
| WebSocket credentials in URL | Could leak secrets into DOM/logs | Rejected by URL validation |
| Desktop permission surprise | Automatic request would be intrusive | Only requested from explicit toggle |
| CSP / hosting headers | Static app does not ship HTTP security headers | Hosting-layer follow-up (see Limitations) |
| Dependency CVEs | Not scanned | Run `pnpm audit` before deployment |

## 8. Recommendations before public hosting

Serve over HTTPS with headers such as `Content-Security-Policy` (`default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'` as required by bundled CSS/font handling), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and a restrictive `Permissions-Policy`. Verify CSP against ECharts/Canvas and worker scripts before enabling.
