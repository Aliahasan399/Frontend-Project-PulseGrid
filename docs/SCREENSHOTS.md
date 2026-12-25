# Screenshot Register

All files in `docs/screenshots/` were captured from the production build served by `vite preview`, using installed Chrome 159 via Playwright (`scripts/capture-screenshots.mjs`, headless). No mockups or generated dashboard images are included.

| File | Route / state | Viewport |
| --- | --- | --- |
| `01-command-center.png` | `/command-center`, normal operations, live stream, fresh local workspace | 1440×900 full page |
| `01b-command-center-traffic-spike.png` | `/command-center`, Traffic Spike armed (baseline phase of cycle) | 1440×900 full page |
| `02-market-intelligence.png` | `/markets`, NOVA candles, watchlist, simulated session | 1440×900 full page |
| `03-infrastructure-observatory.png` | `/infrastructure`, Latency Surge scenario after ~9 s | 1440×900 full page |
| `04-service-detail.png` | `/infrastructure/payments-api`, charts + rules + incidents | 1440×900 full page |
| `05-stream-explorer.png` | `/stream`, live retained sample, all columns fitted | 1440×900 full page |
| `06-alert-center.png` | `/alerts`, after real Payments P95 alert fired from traffic/latency pressure | 1440×900 full page |
| `07-incident-management.png` | `/incidents`, auto-created incident drawer with linked alert | 1440×900 viewport |
| `08-session-replay.png` | `/replay`, “Incident · Flash Traffic Spike” scrubbed to 00:32 | 1440×900 full page |
| `09-performance-laboratory.png` | `/performance`, after one real optimized 10,000/s × 5 s run | 1440×900 full page |
| `10-engineering-showcase.png` | `/engineering`, architecture + latest saved benchmark | 1440×900 full page |
| `11-settings.png` | `/settings`, default preferences | 1440×900 full page |
| `12-light-command-center.png` | `/command-center` in light theme, fresh context | 1440×900 full page |
| `12b-light-market-intelligence.png` | `/markets` in light theme | 1440×900 full page |
| `13-mobile-command-center.png` | `/command-center` mobile layout with bottom nav | 390×844 viewport |
| `14-mobile-market-intelligence.png` | `/markets` mobile layout | 390×844 viewport |
| `15-mobile-more-drawer.png` | Mobile “More” workspace drawer | 390×844 viewport |

The gender-neutral dark/light tokens, component styling and screenshots come from the code in this repository; changing styles requires re-running `pnpm build && pnpm screenshots` to refresh them.
