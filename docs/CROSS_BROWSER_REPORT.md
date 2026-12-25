# Cross-Browser Verification Report

Date: 2026-12-25 (local Windows 11 machine, headless browsers, production preview build `pnpm preview` at `http://localhost:4173`). CI runs the same suite on `ubuntu-latest` via GitHub Actions (see `docs/PRODUCTION_VERIFICATION.md`).

## 1. Matrix

| Browser | Version | Tests executed | Result | Limitations |
| --- | --- | --- | --- | --- |
| Google Chrome (installed, `channel: chrome`) | 159.0.8154.113 | 16 Playwright E2E tests in 5 spec files, axe-core scans (10 dark routes + 3 light routes), 390/768 overflow checks | **16 / 16 passed** | Headless; no native paint timing |
| Microsoft Edge (installed, `channel: msedge`) | 159.0.4402.78 | Same 16 Playwright E2E tests + axe-core scans | **16 / 16 passed** | Headless Chromium engine |
| Firefox (Playwright bundled `firefox`) | 162.0.1 | Same 16 Playwright E2E tests + axe-core scans | **16 / 16 passed** | Playwright's patched Firefox build, not a manually installed Firefox |
| WebKit (Playwright bundled `webkit`) | 27.2 (webkit-2413) | Same 16 Playwright E2E tests + axe-core scans | **16 / 16 passed** | **Not native Safari.** WebKit engine on Windows; no macOS/iOS Safari testing |
| Chromium (Playwright bundled, CI) | Playwright 1.66 bundled Chromium | Same 16 tests in GitHub Actions | See CI run in `docs/PRODUCTION_VERIFICATION.md` | Linux runner, not installed Chrome |

Safari (macOS) and real iOS/Android devices were **not** available and are not claimed as tested.

## 2. What the 16 E2E tests cover (identical per browser)

| Spec | Tests | Coverage |
| --- | ---: | --- |
| `markets-infrastructure.spec.ts` | 3 | Simulated-data banner, candle canvas, watchlist add + reload persistence, line chart, URL symbol switch, comparison chart, portfolio add + invalid quantity validation, service-failure scenario propagation to `payments-api` down, service detail charts/rules/incidents, invalid service route fallback |
| `navigation-appearance.spec.ts` | 2 | `/` → `/command-center`, all 10 destinations, light theme persistence through reload, dark restore, accent change, Ctrl+K palette entity search + Enter, `>` command mode, arrow keys/Escape, topbar pause/resume/refresh, zero page errors |
| `operations-flow.spec.ts` | 2 | Traffic Spike → real CPU/latency alert → acknowledge; auto-opened linked incident → assign owner → note → Identified → Monitoring → Resolve; wait for IndexedDB persistence then reload; manual incident; rule form validation; create NOVA %-change rule; desktop permission toggle opt-in |
| `responsive-a11y.spec.ts` | 6 | 10 routes × 2 viewports (390×844, 768×1024) no page-level horizontal overflow; mobile bottom nav + More drawer; keyboard skip link; axe WCAG 2.1 A/AA scan on 10 routes dark; axe scan on settings/command-center/stream light |
| `stream-replay-performance.spec.ts` | 3 | Virtualised rows bound, NOVA search, raw JSON drawer, copy toast, filtered CSV download, saved filter + reload + apply, column toggle, WebSocket URL validation, clear history confirmation; replay play/pause/scrub/2× speed/outage session shows `payments-api down`/export-import round-trip; Performance Lab optimized 10k × 5 s run, JSON export, naive mode cap at 1,000/s, naive run, history count 2, reload persistence |

## 3. Browser-specific issues found and resolved

1. **WebKit skip link not reachable by first Tab** — Safari/WebKit excludes hyperlinks from the default Tab cycle unless full keyboard access is enabled. The E2E test now focuses the skip link explicitly for WebKit and still verifies visibility, focus and Enter activation; Chromium, Edge and Firefox assert the real first-Tab focus path. This is a platform difference, not an app defect.
2. **WebKit portfolio modal race** — opening the modal initialised quantity/price in a `useEffect`; fast input in WebKit could be overwritten. `openPositionModal` now initialises the form synchronously before opening. All 16 WebKit tests pass.
3. **WebKit axe contrast during page entry** — the `.page-enter` animation started at opacity 0; Lighthouse/axe sampling early saw blended colours. Entry animation now animates only `transform` (no opacity), so contrast is stable from first paint. `markets` passed axe in WebKit afterwards.
4. **CSP font blocking** — the initial CSP `font-src 'self'` blocked data-URI font subsets injected by Vite's Fontsource CSS; `font-src 'self' data:` is required. Verified locally on the sub-path build and on the public deployment (zero CSP console errors).
5. **CSS chunk for Replay** — Replay used `.stream-stats` classes defined in the Stream Explorer chunk; Replay now imports that stylesheet.

## 4. Rendered requestAnimationFrame cadence across engines (audit, not an E2E result)

`scripts/audit-raf-cadence.mjs` → `docs/evidence/raf-cadence-audit.json` (2500 ms rAF timestamp collection, 1440×900, headless):

| Browser | `about:blank` fps (median delta) | `/performance` fps (median delta) |
| --- | --- | --- |
| Chrome 159 | 72.6 (13.30 ms) | 75.0 (13.30 ms) |
| Edge 159 | 72.6 (13.30 ms) | 75.0 (13.30 ms) |
| Firefox 162.0.1 | 71.8 (13.34 ms) | 75.0 (13.34 ms) |
| WebKit 27.2 | 62.1 (16.00 ms) | 28.4 (34.00 ms) |

Headless Chromium and Firefox emit rAF callbacks at their own ~75 Hz cadence regardless of page, which is why the app reports “rAF callback cadence” and not paint duration. WebKit headless dropped on `/performance` under concurrent test processes; that is an environment observation, not a verified Safari user-FPS claim.

## 5. CI cross-browser strategy

`.github/workflows/ci.yml` installs only the needed Playwright browser per matrix job (`chromium`, `firefox`, `webkit`), builds the production bundle at base `/`, runs `pnpm exec playwright test --project=<browser>`, and uploads `playwright-report` and `test-results` on failure. Latest run result and URL: `docs/PRODUCTION_VERIFICATION.md`.
