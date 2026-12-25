# Production Release Checklist

Date: 2026-12-25 · Release commit: see `git log -1 --oneline` (main).

## Build & artifacts

- [x] `pnpm typecheck` passes (TS 6.0.3 strict).
- [x] `pnpm lint` passes with 0 warnings.
- [x] `pnpm test` — 9 files, 72 tests pass.
- [x] `pnpm build` emits `index.html`, `404.html`, `.nojekyll`, `theme-init.js`, `robots.txt`, `favicon.svg`, hashed JS/CSS chunks, worker chunks (`stream.worker-*.js`, `benchmark.worker-*.js`), self-hosted fonts.
- [x] Production build contains CSP meta policy; no dev server references (`localhost:5173`) in `dist/`.
- [x] Sub-path build (`PULSEGRID_BASE=/Frontend-Project-PulseGrid/`) produces `/Frontend-Project-PulseGrid/assets/...` references.
- [x] `dist` is git-ignored; deployment workflow builds from lockfile.

## Hosting configuration (GitHub Pages, workflow build type)

- [x] Pages enabled with `build_type: workflow`; HTTPS enforced.
- [x] Deploy workflow triggers only on push to `main` and manual dispatch; `contents: read` at top, `pages: write` + `id-token: write` only on deploy job; environment `github-pages`.
- [x] Build job runs typecheck, lint, unit tests and production build before uploading Pages artifact.
- [x] SPA fallback: `404.html` copy of `index.html`; router basename derived from Vite `BASE_URL`.
- [x] CSP meta: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'`.
- [x] External `theme-init.js` removes inline-script requirement.
- [ ] Response-level headers (X-Content-Type-Options, Referrer-Policy, Permissions-Policy, response CSP): **not supported by GitHub Pages** — meta CSP only; documented limitation; recommend header-capable host later.
- [x] HSTS provided by GitHub Pages (`max-age=31556952`); asset cache `max-age=600` (not immutable).

## CI

- [x] `.github/workflows/ci.yml`: triggers on pull_request, push to main, manual dispatch; concurrency cancels superseded runs.
- [x] Quality job: frozen-lockfile install, typecheck, lint, test, build with Pages base path, artifact summary/upload.
- [x] E2E matrix: chromium, firefox, webkit; Playwright browsers installed per matrix; failure artifacts (report + test-results) uploaded only on failure.
- [x] Latest CI run on `main`: see `docs/PRODUCTION_VERIFICATION.md` for run URL/result.
- [x] `.github/dependabot.yml`: weekly npm + GitHub Actions updates, grouped, TypeScript ≥6.1 ignored until typescript-eslint supports it.

## Verification

- [x] Local E2E: Chromium 16/16, Edge 16/16, Firefox 16/16, WebKit 16/16.
- [x] Public deployment verification script: `node scripts/verify-deployment.mjs` (40 checks) passed.
- [x] `pnpm audit`: 0 vulnerabilities (20 dependencies).
- [x] `gitleaks detect`: 0 leaks (8 commits).
- [x] Lighthouse reports saved under `docs/evidence/lighthouse/`.
- [x] Screenshots in `docs/screenshots/` captured from production preview build.
- [x] Benchmark v2 saved under `docs/evidence/benchmark-v2/`; historical v1 preserved.
- [ ] Native Safari, real iOS/Android devices: not available in this environment.
- [ ] Screen reader (NVDA/JAWS/VoiceOver) manual session: not performed.
- [ ] Multi-hour soak test: not performed.

## Documentation

- [x] README updated with live demo URL, case study link, performance evidence and limitations.
- [x] `docs/CASE_STUDY.md`, `docs/PORTFOLIO_PROFILE.md`, `docs/INTERVIEW_DEMO_SCRIPT.md`, `docs/INTERVIEW_QA.md`, `docs/INTERVIEW_QUICK_REVISION.md`.
- [x] `docs/NEXT_PROJECT_PROPOSAL.md`, `docs/NEXT_PROJECT_MASTER_PROMPT.md` (no new repo created).
- [x] `docs/SECURITY_AUDIT.md`, `docs/CROSS_BROWSER_REPORT.md`, `docs/LIGHTHOUSE_REPORT.md`, `docs/PRODUCTION_VERIFICATION.md`, `docs/FINAL_REPORT.md`.

## Post-release actions (optional)

- Set repository homepage URL to the live demo and add topics (frontend, react, typescript, web-workers, observability, performance, vitest, playwright).
- Consider Cloudflare Pages with `_headers` for response-level CSP/HSTS/Referrer-Policy/Permissions-Policy if desired.
- Run a long soak benchmark and record memory plateau in `docs/evidence/`.
