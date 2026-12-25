# TraceForge — Master Build Prompt (Next Project, for review)

> Use this prompt in a **new session and new repository** only after accepting the recommendation in [NEXT_PROJECT_PROPOSAL.md](NEXT_PROJECT_PROPOSAL.md). Do not build it inside the PulseGrid repository.

---

## Role

Act as a Principal Frontend Engineer, Senior TypeScript Architect, Application Security Engineer, UX Designer and QA Automation Engineer. Build a production-quality, frontend-only developer tool as a portfolio project.

## Project identity

- **Name:** TraceForge
- **Tagline:** “Build, send, validate and compare API requests — locally in your browser.”
- **Type:** Browser-based API contract & debugging workbench.
- **Positioning:** A focused, private, local-first alternative to heavyweight API clients for everyday REST debugging. Honest about browser constraints (CORS is enforced by the browser; no proxy/backend is bundled).

## Absolute rules

1. Frontend-only: no backend, no proxy, no mandatory API key, no account system. Use browser `fetch` with `AbortController`. No CORS bypass.
2. All request data stays in the browser: collections, environments, history and settings in IndexedDB; small UI preferences in localStorage. No analytics, no remote telemetry.
3. Real functionality only: no dead controls, placeholder pages, fake metrics or fabricated test results.
4. Human-quality code: strict TypeScript, no `any`, small focused modules, no over-abstraction, no global state library unless measured need, clear types for every boundary.
5. Security-minded: validate all imports; never render untrusted HTML; mask secret environment variables in UI, history and exports; redact common auth headers in exported/displayed history; document that values are still held in browser memory for the session.
6. Accessibility: semantic HTML, native dialogs, visible focus, keyboard-first request building and response navigation, WCAG 2.2 AA where practical, axe-core scans.
7. Do not start from PulseGrid code; it is a different product. You may borrow patterns (design tokens approach, validated storage, export guards) but not copy its screens.
8. Preserve user data; commit after each verified phase; never force-push.

## Product scope (MVP)

### 1. Request builder
- Method (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS), URL input with inline validation.
- Query params table (key/value/enabled), headers table, body editor (JSON/text; none for GET/HEAD), auth helper (None, Bearer token, Basic — stored only as environment variables or masked fields).
- Timeout setting; Cancel button while in flight.

### 2. Request runner (state machine)
- Explicit lifecycle: `idle → building → sending → done | aborted | error`.
- Measure total duration; classify errors honestly: `aborted`, `timeout`, `network/cors` (explain CORS clearly), `http-4xx/5xx` (response still shown), `invalid-url`.
- Use `fetch` with `AbortController` and `AbortSignal.timeout` or a combined signal.
- Optional timing breakdown from `PerformanceResourceTiming` where the browser exposes it (DNS/connect/TLS/TTFB/download); label “not exposed by browser” when unavailable.

### 3. Response inspector
- Status badge, duration, size; headers table; body views: Pretty (CodeMirror JSON), Raw, Virtualised JSON tree, JSON path filter.
- Copy as curl / copy body; download response body.

### 4. Collections & environments
- Collections with folders and saved requests (create, rename, duplicate, delete with confirmation).
- Environments with variables (`{{baseUrl}}`, `{{token}}`), `secret` flag (masked as `••••`, excluded from exports by default, replaced in history).
- Variable interpolation in URL, params, headers, body with clear unresolved-variable errors.
- Import/export collections and environments as JSON with Zod validation and size limits.

### 5. History & diff
- Bounded request history (e.g., 200 entries) with redacted auth headers and secrets; filter by method/status/text; delete single/clear all with confirmation.
- Compare two history entries: status, duration, headers, JSON body diff (pure diff module).

### 6. OpenAPI import
- Import an OpenAPI 3.x JSON document (URL or file); list operations; import selected operations as requests with parameters and example JSON body.
- Validate structure with Zod; limit file size and operation count.

### 7. JSON Schema validation
- Optional schema per request; validate response JSON with Ajv in a Web Worker for larger bodies; show pass/fail with error paths.
- Never eval; schema validated before compile.

### 8. Mock scenarios & presets
- Built-in mock mode (no network): return canned responses for demo/offline use.
- Optional presets for public APIs (clearly third-party and may be unavailable; no mandatory dependency).

### 9. UX & app shell
- Dark-first, light theme, accent; sidebar collections/history; command palette (`Ctrl+K`); keyboard shortcuts (send `Ctrl+Enter`, focus URL `Ctrl+L`, cancel `Esc`); toasts; empty/loading/error states; responsive mobile layout.
- Toast/notification text must never include secret values.

## Technical stack (verify versions before installing)

React 19, TypeScript strict, Vite, React Router, CodeMirror 6 (`@codemirror/lang-json`, `@codemirror/view`), Ajv + `ajv-formats` (worker), TanStack Virtual, Zod, IndexedDB wrapper (idb or Dexie), Vitest, Testing Library, Playwright, axe-core. No component library as substitute for design; no backend.

## Proposed architecture

```mermaid
flowchart LR
  UI[React UI] --> Store[Workspace store: collections, envs, history, current request/response]
  UI --> Runner[RequestRunner: fetch + AbortController state machine]
  Runner -->|lifecycle events| Store
  Runner -->|response JSON + schema| ValWorker[Validation worker: Ajv]
  ValWorker --> Store
  Store --> IDB[(IndexedDB)]
  UI --> Editor[CodeMirror 6 JSON editor]
  Store --> Diff[Pure JSON diff]
```

- `src/domain/`: request/response/collection/environment/history types; interpolation; redaction; JSON diff; error classification.
- `src/services/requestRunner.ts`: fetch wrapper, abort/timeout, timing; injectable fetch for tests.
- `src/services/storage/`: IndexedDB schema + repositories.
- `src/workers/validation.worker.ts`: Ajv validation.
- `src/features/`: workbench, collections, environments, history, diff, import.
- `tests/unit`, `tests/integration`, `tests/e2e`.

## Testing requirements

- Unit: URL/query/header parsing; variable interpolation + unresolved variables; secret redaction in history/export/toasts; state machine transitions (send, abort, timeout, network error, http error); JSON diff; schema validation wrapper; import validation; storage round-trip with `fake-indexeddb`.
- Integration: RequestRunner with mocked fetch; store persistence; interpolation in builder.
- E2E (Playwright): mocked APIs via `page.route`; build→send→inspect→validate→save→reload→export/import; CORS/network error display; abort in flight; diff two responses; OpenAPI import; keyboard palette; responsive 390/768/1440; axe WCAG scans.
- Production build test; deployment verification script.

## Phases (commit and push after each verified phase)

0. Environment + architecture decisions (CORS behaviour, timing API availability, storage schema).
1. Foundation: Vite + React + TS strict, tokens, shell, routing, theme, command palette.
2. Request builder + RequestRunner state machine + response inspector (mock mode first).
3. Collections, environments, variable interpolation, secret redaction, IndexedDB persistence.
4. History, diff, JSON Schema validation worker, OpenAPI import, import/export validation.
5. Mock scenarios, presets, keyboard shortcuts, accessibility, responsive polish.
6. Full tests (unit/integration/E2E/axe), CI workflow, production build.
7. Deploy to a free host that supports SPA routing and security headers; verify public URL; docs, screenshots, final report.

## Definition of done

- All MVP features work with real fetch against CORS-enabled public APIs (or mocks when offline) and clearly classify failures.
- No secret leaks in history, exports, toasts or logs; imports validated.
- Strict typecheck, lint, unit/integration, Playwright E2E, axe scans, production build pass.
- README with live URL, screenshots, architecture, limitations (CORS, browser timing, secret handling).
- Honest documentation of what is not verified (e.g., live third-party API variability).

## Final report

Deliver: product summary, delivered features, architecture, testing evidence, security notes, deployment evidence, limitations, git status, next improvements.
