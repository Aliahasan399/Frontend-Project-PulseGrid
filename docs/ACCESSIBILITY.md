# Accessibility Report

Target: **WCAG 2.2 AA where practical**. Automated checks use axe-core 4.14.1 via `@axe-core/playwright` with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`. Automated results are evidence, not proof of full conformance.

## 1. Automated axe results (final run)

Command: `pnpm exec playwright test tests/e2e/responsive-a11y.spec.ts --reporter=line` — 6 tests passed.

### Dark theme — 10 routes, 1440×900, live stream running

| Route | Serious violations | Critical violations |
| --- | ---: | ---: |
| `/command-center` | 0 | 0 |
| `/markets` | 0 | 0 |
| `/infrastructure` | 0 | 0 |
| `/stream` | 0 | 0 |
| `/alerts` | 0 | 0 |
| `/incidents` | 0 | 0 |
| `/replay` | 0 | 0 |
| `/performance` | 0 | 0 |
| `/settings` | 0 | 0 |
| `/engineering` | 0 | 0 |

Moderate/minor violations (if any) are logged by the test output and are not treated as absent; they were not part of the pass gate.

### Light theme — 3 representative routes

`/settings`, `/command-center`, `/stream`: **0 serious, 0 critical** WCAG A/AA violations after contrast token fixes. Remaining light-theme routes were not individually scanned.

## 2. Issues found by axe and resolved

| Rule | Example | Fix |
| --- | --- | --- |
| `aria-prohibited-attr` | `<span class="notif-unread-dot" aria-label="Unread">` | Dot is `aria-hidden`; adjacent `.sr-only` text supplies “Unread:” |
| `label-content-name-mismatch` | Sidebar brand / topbar search / topbar stream status / incident rows / replay skip buttons | Removed mismatched aria-labels or changed accessible name to include visible text; bound badge count included in sidebar label; hidden action text added where needed |
| `scrollable-region-focusable` | `.replay-events` scroll container | Added `tabIndex={0}`, `role="region"`, accessible label |
| `color-contrast` (dark) | Active watchlist row description, active session description | Active rows use `--text-secondary` for secondary copy |
| `color-contrast` (light) | Live/paused status, info/success/accent badges, active replay badges, breadcrumbs, muted labels | Darkened light tokens: secondary `#374840`, muted `#52635b`, accent volt `#416400`, cyan `#066875`, green `#0c6b46`, amber `#7b4a00`, red `#b92c2c`, violet `#4938ad`; aligned other light accents |

## 3. Manual checks performed

- **Keyboard skip link:** first `Tab` focuses “Skip to main content” and it is in viewport; after `Enter`, `#main-content` receives focus. (E2E automated assertion.)
- **Command palette:** `Ctrl+K` opens; input focused; ArrowDown/ArrowUp move active descendant; Enter activates; Escape closes dialog and focus returns via native dialog behaviour. (E2E assertions.)
- **Native dialogs/drawers:** `showModal()` supplies focus trapping and Escape; close buttons are labelled; body scroll locks; backdrop click closes.
- **Mobile navigation:** at 390×844 sidebar hides, bottom navigation visible; More opens a labelled “All workspaces” drawer; links navigate. (E2E assertions.)
- **Labels:** form fields wrapped in labels or given explicit accessible names (alert rule form controls use concise `aria-label`s after verbose wrapping hints made names ambiguous). Icon-only buttons have `aria-label` and `title`.
- **Charts:** ECharts containers expose `role="img"` and descriptive `aria-label`s including current values; Lightweight Charts containers have `role="img"` labels and numeric summaries exist in adjacent instrument details/portfolio tables; sparklines are `aria-hidden` with numeric values always shown.
- **Live regions:** toasts render in a polite `aria-live` viewport; palette result count is in a polite live region; continuous telemetry does not spam screen readers with announcements.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` collapses CSS animations/transitions; chart animation preference can disable ECharts transitions. Replay playback is user-initiated (Play button) rather than auto-playing.
- **Zoom:** viewport meta allows zoom (`width=device-width, initial-scale=1.0`, no `user-scalable=no`, no `maximum-scale=1`).
- **Colour:** severity and health use text labels + dots/colour; up/down values include signs and arrows; focus ring uses 2px accent outline with offset.

## 4. Remaining limitations

- Screen-reader testing (NVDA/JAWS/VoiceOver) was not performed in this environment.
- Light theme was axe-scanned on 3 of 10 routes; manual contrast review of other light pages is recommended.
- Canvas chart contents are not navigable data tables; labelled summaries and adjacent numeric data provide an alternative but a full data-table toggle for every chart is not implemented.
- Touch target audit for every small control (some 22–28px toolbar buttons) may fall below 24×24 CSS px AAA guidance in tight areas; primary actions meet larger targets.
- Axe cannot evaluate focus order, motion comfort or real-world contrast on every dynamic chart colour.
