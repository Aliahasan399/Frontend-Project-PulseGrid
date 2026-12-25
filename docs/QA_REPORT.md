# QA Verification Report

Date: 2026-12-25 (local machine). All checks were executed on the final workspace at `F:\FrontendProject(PulseGrid  )`.

## 1. Toolchain checks

| Check | Command | Observed result |
| --- | --- | --- |
| TypeScript strict | `pnpm typecheck` | Pass — no errors (TypeScript 6.0.3) |
| ESLint | `pnpm lint` | Pass — 0 errors, 0 warnings |
| Unit + integration | `pnpm test` | Pass — 9 files, 72 tests |
| Production build | `pnpm build` | Pass — Vite 8.4.6, route/worker chunks emitted |
| Real benchmark | `pnpm benchmark` | Pass — 7 measured runs saved to `docs/benchmark-results.*`; 0 page errors |
| Screenshot capture | `pnpm screenshots` | Pass — 17 captures in `docs/screenshots/`; 0 page errors |
| Full E2E | `pnpm test:e2e` | Pass — 16 tests (5 spec files) |

Playwright uses installed Chrome `channel: chrome` (Chrome 159) and starts `pnpm preview` automatically.

## 2. Automated test suites

### Vitest (9 files, 72 tests)

| File | Tests | Coverage focus |
| --- | ---: | --- |
| `tests/unit/ringBuffer.test.ts` | 8 | Typed-array ring wrap/average/R-7 percentiles/reset; bounded queue drop-oldest/newest; invalid capacities |
| `tests/unit/simulation.test.ts` | 16 | Seed determinism, seed separation, quote/candle integrity, aggregates, traffic-spike coupling, payments outage, gradual memory pressure, error increase, NOVA price shock, volatility, 8 scenarios, sample bounds, event shapes, scenario change event, candle rollover, seeded 24h history |
| `tests/unit/alerts.test.ts` | 11 | gt/lt/eq, cooldown, sustained duration hold + reset, % change window rollover, reset on edit, metric mapping, 6 defaults, calm baseline no-fire, CPU fires on spike, NOVA sell-off fires |
| `tests/unit/incidents.test.ts` | 6 | Create, validation, auto-incident link, valid/invalid transitions, owner/note/reopen |
| `tests/unit/exportPreferences.test.ts` | 10 | CSV formula-injection neutralisation, quoting, CRLF, event/benchmark/settings exports, theme resolution, corrupt/invalid preference fallback, strict import validation |
| `tests/unit/externalClient.test.ts` | 6 | ws/wss validation, credential rejection, normalisation defaults, second/ISO timestamps, payload bounding, malformed rejection |
| `tests/unit/replay.test.ts` | 6 | 300-frame determinism, delta accounting, scenario separation, compact export → validated import round-trip, malformed/oversized rejection, replay position mapping |
| `tests/unit/storage.test.ts` | 3 | IndexedDB set/get/list/delete with `fake-indexeddb`, workspace round-trip, corrupt document rejection |
| `tests/integration/ui.test.tsx` (jsdom) | 6 | PreferencesProvider root attributes + localStorage persistence + reset, ToastProvider, Modal open/close, ConfirmDialog callbacks, MetricCard/SeverityBadge/Switch, Segmented control |

### Playwright E2E (5 files, 16 tests)

| Spec | Tests | Verified behaviour |
| --- | ---: | --- |
| `navigation-appearance.spec.ts` | 2 | `/` → `/command-center`; all 10 destinations via sidebar; light theme persist through reload; dark restore; accent change; Ctrl+K palette; entity search Enter navigation; `>` command mode; arrow keys/Escape/focus; topbar pause/resume/refresh; zero page errors |
| `operations-flow.spec.ts` | 2 | Traffic Spike → real CPU/latency alert fires → acknowledge; auto-created linked incident opens; assign owner; add note; move Identified → Monitoring → Resolve/Reopen; IndexedDB persistence through reload; manual incident creation; empty rule form validation; create NOVA %-change rule; desktop toggle checked off initially and opt-in path invoked |
| `markets-infrastructure.spec.ts` | 3 | Simulated-data banner; candle canvas; star add/watchlist count/reload persistence; line chart; URL symbol switch to AXIS; compare AXIS + NOVA; add VECT portfolio position; invalid quantity validation; Service Failure → payments-api down in table; service detail charts + rules + incidents; Normal scenario; invalid service route fallback |
| `stream-replay-performance.spec.ts` | 3 | Row virtualisation bound; NOVA search; drawer raw JSON; copy toast; filtered CSV download content; save filter + reload + apply; clear filters; Event ID column toggle; WebSocket URL validation; clear history confirmation; replay Play/Pause/clock, pause stability, scrub to 00:30, 2× speed, outage session payments-api down, export → import round-trip; Performance Lab optimized 10k × 5 s completed, generated/processed measured, JSON export contents, naive mode rate auto-adjust to 1,000/s, naive run completed, history count 2, saved-row inspection, reload persistence |
| `responsive-a11y.spec.ts` | 6 | 10 routes at 390×844 and 768×1024 with no page-level horizontal overflow; mobile bottom nav + More drawer navigation; keyboard skip link focus/Enter; axe WCAG 2.1 A/AA scan on 10 routes dark theme with no serious/critical violations; axe scan on settings/command-center/stream light theme with no serious/critical violations |

### Defects found and fixed during verification

1. **Workspace persistence race** — debounce delayed IndexedDB write after resolving an incident, so immediate reload could restore the previous status. Workspace mutations now persist immediately (ordered IndexedDB transactions). E2E reload assertion passes.
2. **Duplicate auto-incidents after cooldown** — a still-active rule created another incident after the previous was resolved. Auto-incident creation now skips when a non-resolved incident exists or a resolved one for the same rule was created within 10 minutes.
3. **Replay styling missing in lazy chunk** — Replay page consumed `.stream-stats` styles only emitted with the Stream Explorer chunk. Replay now imports that stylesheet; stats render as cards.
4. **Accessibility: aria-label prohibited on unread dot** — replaced with `aria-hidden` dot + visually hidden “Unread:” text.
5. **Accessibility: label-content-name-mismatch** — removed conflicting aria-labels on brand/search/tour/skip buttons, matched sidebar alert badge count, added hidden prefixes to incident rows, removed mismatched labels from replay skip buttons, added screen-reader action text to topbar stream status.
6. **Accessibility: scrollable replay event region** — added `tabIndex={0}`, region role and accessible label.
7. **Light-theme contrast failures** — darkened light muted/secondary text and accent/info/success tokens; active watchlist/session descriptions now use secondary text. Light/dark axe scans pass.
8. **Benchmark measurement bug** — worker `performance.now()` zero differs from window zero, inflating event-to-display latency. Switched to shared epoch (`performance.timeOrigin + performance.now()`). Also switched processing latency sampling to amortised windows (1,024 events worker / 256 naive) after cumulative-chunk timing bug and timer quantisation were identified. Benchmark data was re-collected after the fix.
9. **Naive mode missing 2,000/s option** — added 2,000 to rate options so the documented naive cap can be exercised without exceeding it.

## 3. Manual and visual verification

- Screenshots visually reviewed: Command Center, Market Intelligence, Infrastructure, Service detail, Stream Explorer, Alert Center, Incident drawer, Session Replay, Performance Lab, Engineering Showcase, Settings, light theme, mobile.
- Responsive overflow measured programmatically at 390/768; layouts stack intentionally (sidebar → bottom nav, tables → horizontal scrollers, grids → single column).
- Browser run during capture/benchmark: 0 `pageerror` events across all pages and flows.
- No broken images or missing assets; favicon exists; fonts bundled locally.
- Browser session with ego-lite (user-requested): see section 5.

## 4. Known verification gaps

- Firefox and Safari were not run on this machine.
- Automated axe checks cannot prove full WCAG conformance; no manual screen-reader session was performed.
- Lighthouse/performance trace not produced; bundle sizes come from Vite output and benchmark numbers from the lab.
- Headless Chrome benchmark is not a headful paint-cost measurement. No long-duration soak test beyond the 10 s benchmark run.
- External WebSocket mode was verified for URL validation/dialog and normalisation unit tests; no live third-party relay was connected during E2E.
- Desktop OS notification delivery itself was not asserted in headless E2E; explicit opt-in toggle, permission state, and test-notification path were verified.

## 5. Browser tooling notes

- Playwright 1.66 with installed Chrome channel was used for repeatable E2E, axe, benchmarks and screenshots.
- ego-browser CLI (`ego-browser skill` guide followed) was used for an independent smoke pass in the ego lite browser against the production preview: loaded Command Center (title, h1, live status), armed Traffic Spike, observed a real `Payments API P95 breach` alert firing (668.3 ms reached vs 480 ms threshold), navigated to Stream Explorer with 27 virtualised rows rendered, and captured a screenshot. Space finished cleanly.
