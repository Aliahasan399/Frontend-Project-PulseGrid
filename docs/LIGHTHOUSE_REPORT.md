# Lighthouse Report

Date: 2026-12-25 · Tool: Lighthouse 13.8.0 (local install) · Runner: `node scripts/run-lighthouse.mjs` · Raw JSON: `docs/evidence/lighthouse/*.json`.

## 1. Testing conditions (read before looking at scores)

- **What was audited:** the Vite **dev server** (`http://localhost:5173/<route>?audit=1`) with the synthetic stream paused via a dev-only `audit` hook (not present in production builds). This was a deliberate choice: a cold-load audit of the production preview and of GitHub Pages could not be completed reliably from this machine.
  - **GitHub Pages production attempt:** `lighthouse https://aliahasan399.github.io/Frontend-Project-PulseGrid/` (root) produced one valid run with live synthetic ingestion running (mobile 90 performance / 93 accessibility / 92 best practices / 100 SEO; desktop 100/100/96/100). That run saw a transient GitHub edge `503` for a CSS asset (`errors-in-console`), reported `inspector-issues` for the CSP, and 6 mobile `target-size` items. It is **not** a clean cold-load measurement and is not included as a headline score.
  - **Deep routes on GitHub Pages:** Lighthouse failed with `ERRORED_DOCUMENT_REQUEST` because the static host returns HTTP 404 for SPA deep links (the page still boots in a browser; Lighthouse refuses to audit a 404 document).
  - **Production preview attempt:** Lighthouse produced invalid LCP values (tens of seconds with FCP under 1 s and no LCP element) on deep routes, so those runs were discarded.
- **Consequence:** the dev-server scores below are **lower than a production build would achieve** (unbundled ES modules → dozens of requests, large transfers, long main-thread work under simulated throttling). Mobile simulated throttling (Lighthouse `simulate`: 150 ms RTT, ~1.6 Mbps, 4× CPU slowdown) produces **invalid LCP values (74–143 s)** in these dev-mode runs; the mobile **performance scores are therefore not meaningful and are reported as such**, not as a product claim. Desktop runs use Lighthouse's `desktop` preset (no throttling), which is closer to a realistic local desktop load.
- **Routes:** Command Center, Market Intelligence, Stream Explorer, Performance Laboratory (four required routes). Infrastructure Observatory was attempted earlier in dev mode but its report was removed after being superseded.
- **No repetition/averaging** was performed; single run per route/mode.

## 2. Scores

### Desktop (Lighthouse `desktop` preset, throttling method `provided`)

| Route | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS | Speed Index |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/command-center` | 79 | 100 | 100 | 100 | 1.6 s | 2.3 s | 130 ms | 0 | 1.7 s |
| `/markets` | 84 | 97 | 100 | 100 | 1.1 s | 1.7 s | 190 ms | 0 | 1.7 s |
| `/stream` | 96 | 94 | 100 | 100 | 1.0 s | 1.1 s | 0 ms | 0 | 1.1 s |
| `/performance` | 60 | 100 | 100 | 100 | 2.3 s | 3.0 s | 240 ms | 0 | 2.7 s |

### Mobile (Lighthouse `mobile` preset, simulated throttling — dev-mode artifacts)

| Route | Performance | Accessibility | Best Practices | SEO | FCP | LCP (dev-mode artifact) | TBT |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/command-center` | 47* | 100 | 100 | 100 | 0.8 s | 128.4 s* | 2,190 ms |
| `/markets` | 36* | 97 | 100 | 100 | 0.8 s | 142.7 s* | 2,980 ms |
| `/stream` | 37* | 94 | 100 | 100 | 0.8 s | 74.2 s* | 2,300 ms |
| `/performance` | 46* | 100 | 100 | 100 | 0.8 s | 128.9 s* | 2,290 ms |

\* Not a valid mobile performance measurement: 73 dev-module requests / ~23 MB transferred under simulated 1.6 Mbps throttling with an LCP audit that did not identify an element. Do not quote these scores.

### Production root run (GitHub Pages, live stream running, single run)

| Mode | Performance | Accessibility | Best Practices | SEO | FCP | LCP | CLS | TBT |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mobile (simulated) | 90 | 93 | 92 | 100 | 1.2 s | 1.2 s | 0.053 | 380 ms |
| Desktop | 100 | 100 | 96 | 100 | — | — | — | — |

Limitations of this run: one transient GitHub 503 for the CSS asset (Best Practices `errors-in-console`), CSP inspector notice, and 6 mobile `target-size` items (compact segmented controls and small buttons). After this run the segmented controls, link-buttons, chips and small buttons were enlarged to ≥28–30 px (`.btn-sm` 30 px, `.segmented button` 30 px / small 28 px, `.chip` 30 px, `.nav-item` 40 px) and the page-entry opacity animation was removed; these reports were not regenerated because the CSS 503 and deep-link 404 make the deployment unreliable to audit from here.

## 3. Accessibility findings (from Lighthouse)

| Audit | Where | Status |
| --- | --- | --- |
| `color-contrast` in mobile run | Caused by page-entry opacity animation blending text during early sample | Fixed: `.page-enter` now animates transform only |
| `target-size` (6 items, mobile) | Compact segmented controls and small buttons (21–22 px tall) | Mitigated: controls enlarged (see above); not re-measured by Lighthouse |
| `aria-prohibited-attr`, `label-content-name-mismatch`, `scrollable-region-focusable` | Found earlier via axe-core (not Lighthouse) | Fixed and covered by axe scans in 4 browsers |
| Best-practices `inspector-issues` CSP | Dev-mode inline module/style or Pages CSP notice | Dev server only; production build verified with 0 CSP console errors |

## 4. Interpretation of Core Web Vitals

- **FCP** — first contentful paint; desktop dev-mode 1.0–2.3 s, production mobile 1.2 s.
- **LCP** — largest contentful paint; valid desktop values 1.1–3.0 s (dev mode), production mobile 1.2 s. Dev-mode throttled mobile LCP values are artifacts of the unbundled module waterfall and are not used.
- **TBT** — total blocking time during load; desktop dev-mode 0–240 ms; production mobile 380 ms with live synthetic stream and worker running.
- **CLS** — cumulative layout shift: 0 in dev-mode runs; 0.053 in the production mobile run (fixed-size skeletons and charts; small shift likely from fonts/streaming status).

## 5. What would improve scores

1. Re-run Lighthouse against a production build served from a header-capable host (e.g., Cloudflare Pages) with SPA fallback and `_headers`; the dev-mode mobile numbers cannot be fixed without measuring production.
2. Lazy-load ECharts below-the-fold (Markets comparison/portfolio) and defer the shared chart chunk where not needed at first paint.
3. Run the accessibility target-size checks after the CSS changes on the deployed build.
4. Repeat runs (3–5) and report median + range.
