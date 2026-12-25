# Security Audit — PulseGrid (2026-12-25)

Scope: first-party source under `src/`, `public/`, `index.html`, build config (`vite.config.ts`), workflows (`.github/`), dependencies, production `dist/` bundle, optional WebSocket adapter, notification helper and exports. No penetration test or external SAST service was executed.

## 1. Tools and raw evidence

| Check | Command | Result | Evidence |
| --- | --- | --- | --- |
| Dependency advisories | `pnpm audit --json` (pnpm 11.9.0, lockfile) | Exit 0 — 0 info/low/moderate/high/critical; 0 advisories across 20 dependencies | `docs/evidence/pnpm-audit.json` |
| Secret scanning (git history) | `gitleaks detect --source . --redact` (gitleaks 8.30.1) | 8 commits scanned, ~1.28 MB, **no leaks found** | `docs/evidence/gitleaks-report.json` (`[]`) |
| Build secret grep | deploy workflow `grep` for token patterns (`ghp_…`, `github_pat_…`, `AKIA…`) and `localhost:5173` in `dist/` | No matches | `.github/workflows/deploy-pages.yml` |
| Source pattern review | Search for `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, `document.write` in `src/` | No occurrences | source review |
| External resource review | `index.html`, fonts, scripts | Self-hosted only (`@fontsource-variable/*`, local assets, local `theme-init.js`) | `dist/index.html` |
| Notification API | `requestPermission` call sites | Only inside the explicit Alert Center toggle handler | `src/services/notifications/desktop.ts`, `src/features/alerts/AlertsPage.tsx` |

Dependabot is enabled via `.github/dependabot.yml` (weekly npm and GitHub Actions updates). TypeScript major bumps ≥6.1 are ignored until `typescript-eslint` supports TypeScript 7 (peer `<6.1.0`); the first Dependabot TypeScript 7.1 PR correctly failed CI and is not merged.

## 2. Dependency findings

No advisories reported by `pnpm audit` at audit time. Direct runtime dependencies: React 19.3.1, React Router DOM 7.18.8, ECharts 6.1.0, Lightweight Charts 5.4.0, TanStack Virtual 3.15.4, lucide-react 1.96.0, Zod 4.6.7, two Fontsource packages. Dev-only: Vite, TypeScript, Vitest, Testing Library, Playwright, axe-core, ESLint, cross-env, fake-indexeddb, jsdom. No paid or non-MIT/ISC/Apache-licensed runtime packages; licences not individually audited with a licence scanner.

## 3. Secret scan

- `gitleaks` scanned all 8 commits present at scan time: 0 findings.
- No `.env` files tracked; `.gitignore` excludes `.env*` except `.env.example` (no such example exists; app has no runtime secrets).
- GitHub Actions workflows use only `GITHUB_TOKEN` and the Pages `id-token`; no hard-coded tokens. GitHub CLI credentials are stored in the OS keyring and were never printed.
- Screenshots (`docs/screenshots/`) contain only synthetic data and no personal information.
- No credential rotation is required based on the scan.

## 4. Application security review

| Area | Implementation | Finding |
| --- | --- | --- |
| XSS | React text rendering only; raw JSON in `<pre>` text node | No unsafe HTML rendering found |
| CSV exports | `csvCell` prefixes strings starting with `= + - @`, tab or CR with `'`; quotes delimiters/newlines; numeric negatives preserved | Formula-injection protection present and unit-tested |
| JSON imports | Preferences: strict Zod schema + 1 MB cap + confirmation; alert rules: schema + metric/scope checks; replays: structural validation, 12 MB cap, ≤1,200 frames, ≤50k events, ≤200 events/frame | Rejects malformed/oversized input; errors shown inline |
| WebSocket URL | `validateWebSocketUrl`: only `ws:`/`wss:`, no embedded credentials, ≤512 chars | Pass; unit tested |
| WebSocket messages | `parseExternalEvent`: required entity + valid severity; known enums or safe fallback; finite timestamps/value; primitive payload only, ≤20 keys, bounded strings; invalid counted | Pass; unit tested |
| WebSocket overload | 2,000-event drop-oldest queue flushed every 100 ms; pending/invalid/dropped counters | App-level only; documented no transport backpressure |
| Worker messages | Typed discriminated unions; `StreamService` ignores messages from stale worker instances; malformed message shows error state | Pass |
| Downloads | `downloadTextFile` uses Blob + object URL + anchor; filename sanitised (control and reserved characters removed, length capped) | Pass |
| Storage | Preferences in `pulsegrid.preferences.v1`; IndexedDB `pulsegrid-local`/`kv`; reset controls in Settings | Local origin only; clear site data removes all |
| Notifications | Permission requested only from explicit user toggle; local icon path derived from `BASE_URL` | Pass |
| Error messages | User-facing toasts/banners show validation or connection state; no stack traces or secrets shown | Pass |
| Retention | Bounded event buffer, history caps, replay/import caps | Pass |

No new vulnerabilities were found in this review. No code change was required for security findings; the only production change was moving the theme-init inline script to an external same-origin file so the CSP can use `script-src 'self'` without `'unsafe-inline'`.

## 5. HTTP security headers (public deployment)

Observed from `https://aliahasan399.github.io/Frontend-Project-PulseGrid/` via `fetch` in `scripts/verify-deployment.mjs` (saved in `docs/evidence/deployment-verification.json`):

| Header / policy | Observed | Note |
| --- | --- | --- |
| HTTPS | Yes | GitHub Pages TLS |
| `Strict-Transport-Security` | `max-age=31556952` | Provided by GitHub Pages |
| `Content-Type` | `text/html; charset=utf-8` | OK |
| `Cache-Control` (HTML) | `max-age=600` | index not cached indefinitely |
| `Cache-Control` (hashed JS) | `max-age=600` | not immutable, but hashed names |
| `Content-Security-Policy` (response header) | **absent** | GitHub Pages limitation |
| CSP meta in HTML | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'` | Enforced by browser; `style-src 'unsafe-inline'` needed for chart libraries; no `unsafe-eval` |
| `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, frame restrictions | **absent** | GitHub Pages limitation; `object-src 'none'` and default-src restrict plugins in meta CSP |

**Residual risk:** meta CSP cannot restrict `frame-ancestors` (ignored in meta), and GitHub Pages cannot send response-level headers. Moving to a header-capable static host (e.g., Cloudflare Pages with `_headers`) is recommended to enforce CSP at the HTTP layer and add `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `frame-ancestors 'none'`. Local dev-mode Lighthouse reported a CSP inspector notice on a dev-server inline style/module; the production build was verified without CSP console errors in `scripts/verify-deployment.mjs`.

## 6. Residual risks and follow-ups

- `pnpm audit` and gitleaks ran locally on 2026-12-25; they are not wired into CI. Run before each release.
- Optional external WebSocket endpoint is user-supplied; credentials in URL are rejected but query-string secrets would remain in React state for the session.
- Browser extensions or local device access can read local storage; this is a static frontend with no server-side secrets.
- GitHub Pages cannot set response-level security headers (see §5).
- `pnpm audit` does not detect licence or supply-chain reputation issues; dependency versions are pinned by lockfile.
