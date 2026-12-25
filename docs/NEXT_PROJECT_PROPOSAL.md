# Next Portfolio Project — Proposal (Recommendation for Review)

> Status: **recommendation only.** No new repository was created and no implementation was started. Review this proposal, then use [NEXT_PROJECT_MASTER_PROMPT.md](NEXT_PROJECT_MASTER_PROMPT.md) when you are ready to begin.

---

## 1. Portfolio gap analysis (verified 2026-12-25)

Repository state inspected via GitHub API and local folders (read-only):

| Project | What it is | Live demo | Local state |
| --- | --- | --- | --- |
| **PocketLedger** | Local-first personal finance (Next.js, React, TS, IndexedDB): accounts, budgets, CSV import, reports | https://aliahasan399.github.io/Frontend-Project-pocketLedger/ (200) | `F:\FrontendProject(PocketLadger)` — local folder has no `package.json` at root; source-of-truth is the GitHub repo |
| **WorkNest** | Frontend-only collaborative workspace: Kanban, docs, whiteboard, mind maps, calendar, BroadcastChannel tab sync | https://aliahasan399.github.io/Frontend-Project-WorkNest/ (200) | `F:\FrontendProject(WorkNest)` — Vite/TS, vitest + playwright scripts, commit `051c24f` |
| **DiffLens** | Client-side PR review workspace: diff view, rule engine, findings, risk score, review report; calls public GitHub REST API | https://aliahasan399.github.io/FrontendProject-DIFFLENS/ (200) | `F:\FrontendProject(DIFFLENS)` — Vite/TS, vitest + playwright, commit `c28f44f` |
| **CityPulse** | Dhaka city dashboard: weather, air quality, routing, map, public providers; labels unverified data as demo | https://aliahasan399.github.io/Frontend-Project-CityPulse/ (200) | `F:\FrontendProject(CityPulse)` — Next.js, vitest + playwright, commit `912cbae` |
| **LocalFlow AI Studio** | Browser-local AI document workspace (summarise, rewrite, source-grounded Q&A, compare); local inference | **Not published** — local GitHub repo is empty and no GitHub Pages URL resolves | `F:\FrontendProject(LOCALFLOW AI STUDIO)` — Vite/TS, vitest + playwright, commit `7d967b3` |
| **PulseGrid** | Real-time market + infrastructure observability (this project) | https://aliahasan399.github.io/Frontend-Project-PulseGrid/ (200) | `F:\FrontendProject(PulseGrid  )` — complete |

### Skills matrix

| Skill area | Strong existing evidence | Gaps / weak evidence |
| --- | --- | --- |
| Complex frontend architecture | PulseGrid (worker pipeline, snapshot store), WorkNest (normalised domain model), CityPulse | — |
| Data-heavy interfaces | PulseGrid, PocketLedger, DiffLens | — |
| Real-time / streaming | PulseGrid | — |
| Collaboration / sync | WorkNest (BroadcastChannel, multi-view workspace) | Server-backed multi-user sync (out of scope for frontend-only) |
| Graph / canvas interaction | WorkNest whiteboard/mind maps, CityPulse maps | Graph layout + interactive canvas editing beyond whiteboard |
| Browser APIs | PulseGrid (Workers, IndexedDB, Notification, WebSocket adapter), WorkNest, PocketLedger | Streaming HTTP, EventSource/SSE, drag-and-drop file APIs, clipboard, share target |
| Networking beyond simple REST | DiffLens (GitHub REST), CityPulse (public providers) | **Request lifecycle control**: `AbortController`, streaming responses, CORS/error taxonomy, retries, timeout, request/response diffing, timing waterfall — no project owns this deeply |
| Developer tooling | DiffLens (diff parsing, rules, risk scoring) | **API contract tooling**: OpenAPI import, JSON Schema validation, response comparison, environment profiles |
| Editor / text UX | LocalFlow (documents), DiffLens (diff view) | Structured JSON editor with path explorer, keyboard-first workbench, command palette for actions |
| Offline-first design | PocketLedger, WorkNest, LocalFlow (PWA), PulseGrid | — |
| State machines | PulseGrid (incident lifecycle, alert evaluator), WorkNest | Explicit request lifecycle state machine (idle → building → sending → streaming → done/aborted/error) |
| Workflow orchestration | DiffLens (review pipeline), LocalFlow | Chained request workflows / collection runner |
| Security | PulseGrid (import validation, CSV guard), DiffLens (client-only) | Handling user-supplied secrets in env profiles safely; redaction in exports/history |
| Accessibility | All recent projects include axe/Playwright checks | — |
| Testing | PulseGrid (72 unit/integration + 16 E2E × 4 browsers), others have vitest/playwright scripts | — |
| Real-world APIs | CityPulse, DiffLens | **User-supplied arbitrary APIs** (any REST endpoint, any auth header) — a distinct, genuinely useful developer tool problem |

**Repeated concepts across the portfolio:** dashboards/cards, local-first IndexedDB, static GitHub Pages deployment, Playwright/Vitest, dark themes, command palettes, charts, AI-assisted document work. **Missing:** a serious browser **networking workbench** with request lifecycle control, schema validation and API debugging.

**Conclusion:** do not build another dashboard, finance tracker, whiteboard or diff reviewer. The clearest gap is a **developer-facing API request/debugging workbench**.

---

## 2. Three new project directions evaluated

### Candidate A — **TraceForge: API Contract & Debugging Workbench** *(developer tool, browser networking)*

1. **Problem solved:** developers need a local, private place to compose HTTP requests, inspect and validate responses against schemas, compare environments and debug timing/errors — without sending data to a cloud workspace.
2. **Target users:** frontend/backend/full-stack developers, QA engineers, students learning APIs.
3. **Daily-life usefulness:** high — replacing manual curl/Postman snippets for quick local work; usable with public APIs immediately.
4. **Main features:** REST request builder (method, URL, params, headers, auth helpers, body), collections & folders, environments (variables, secret masking), request history (bounded), OpenAPI 3 import (operations → requests), JSON Schema response validation, response inspector (pretty/raw/headers/timing), JSON path explorer, response diff between two runs, mock/scenario responses, `AbortController` cancellation, request timing breakdown (DNS/TCP/TLS/TTFB/download where exposed; total duration always), error taxonomy (CORS/network/abort/HTTP status), import/export of collections/environments, keyboard shortcuts, local-first IndexedDB, optional public-API presets.
5. **Unique frontend engineering challenges:** browser networking boundaries (CORS is enforced by the browser — the tool must explain it honestly, not bypass it), request lifecycle state machine, cancellation, race-free state sync across tabs/collections, schema validation of untrusted responses, secret handling and redaction in history/exports, large JSON virtualisation, timing waterfall, URL/query/header parsing edge cases, complex editor interaction.
6. **Proposed stack:** React 19, strict TypeScript, Vite, React Router, Zustand or built-in external store (decide at build), Zod + Ajv (JSON Schema), CodeMirror 6 (JSON/text editor), TanStack Virtual (large JSON tree/history), IndexedDB via idb/Dexie, Vitest, Playwright, axe-core.
7. **Architecture:** local-first; `RequestRunner` service around `fetch` + `AbortController` emitting typed lifecycle events; collections/environments/history in IndexedDB; schema validation worker for large JSON; diff engine pure module; no backend.
8. **Testing:** unit tests for URL/query parsing, variable interpolation, secret redaction, state machine, diff algorithm, schema validation; integration with mocked `fetch`; Playwright with route interception for request/response flows; a11y.
9. **Portfolio value:** demonstrates browser networking mastery, state machines, editor UX, schema validation, security-minded secret handling — distinct from every existing project.
10. **Complexity:** medium-high (comparable to DiffLens + networking depth).
11. **Different from others:** DiffLens analyses diffs locally; CityPulse calls fixed public APIs; TraceForge lets the user call arbitrary APIs with full lifecycle control.

### Candidate B — **Flowboard: Visual Workflow / Automation Studio** *(workflow orchestration, node graph)*

1. **Problem solved:** people want to chain small browser-side tasks (HTTP request → transform → condition → notification/file) visually and run them locally.
2. **Target users:** automation-curious developers, ops learners, students.
3. **Daily-life usefulness:** medium — real automation needs a backend or credentials; browser-only limits what can run.
4. **Main features:** node canvas (drag, connect), typed ports, triggers (manual, interval), HTTP node, JSON transform, condition, delay, output; run history; run state machine; import/export JSON; templates.
5. **Unique challenges:** graph layout and canvas interaction, topological execution with cancellation, cycle detection, state machine for node runs, accessibility of canvas.
6. **Stack:** React + TS + Vite, custom SVG/Canvas or React Flow, Zod, Vitest, Playwright.
7. **Value:** strong graph/canvas and orchestration evidence.
8. **Complexity:** high — a serious graph editor plus executor is a large build; overlaps WorkNest’s canvas skills.
9. **Different:** yes (execution DAG rather than telemetry pipeline), but risk of scope creep and lower daily usefulness without a backend.

### Candidate C — **OpenAtlas: Interactive Open-Data Explorer** *(data catalogue, query builder, charts)*

1. **Problem solved:** exploring public open datasets (e.g., city open-data JSON/CSV) with filtering, grouping and charts without a backend.
2. **Target users:** analysts, students, journalists, civic developers.
3. **Daily-life usefulness:** medium-high for students/analysts; depends on availability of CORS-friendly public datasets.
4. **Main features:** dataset import (CSV/JSON/URL), schema detection, filter/group/aggregate query builder, virtualised data table, charts, export, saved views.
5. **Unique challenges:** client-side query engine over large data, virtualisation, streaming CSV parsing (Web Streams), schema inference, accessibility of charts.
6. **Stack:** React + TS, DuckDB-WASM or custom typed engine (bundle-size risk), ECharts, TanStack Virtual, PapaParse, Vitest, Playwright.
7. **Value:** strong data-engineering evidence.
8. **Complexity:** medium-high; overlaps PulseGrid’s data-heavy/charting evidence and CityPulse’s civic data angle.
9. **Different:** moderately — still data-heavy interfaces with charts.

---

## 3. Scoring and ranking

Scale 1–5 (5 = best).

| Criterion | TraceForge (A) | Flowboard (B) | OpenAtlas (C) |
| --- | ---: | ---: | ---: |
| Portfolio differentiation | **5** | 4 | 3 |
| Technical depth | **5** | 5 | 4 |
| Practical usefulness | **5** | 3 | 4 |
| Learning value | **5** | 4 | 4 |
| Frontend engineering relevance | **5** | 4 | 4 |
| Feasibility (solo, CPU-friendly) | **4** | 3 | 3 |
| Maintainability | **4** | 3 | 4 |
| CPU / local dev requirements | **5** | 4 | 3 (WASM/large data) |
| Demonstration potential | **5** | 4 | 3 |
| **Total** | **43** | **34** | **32** |

**Recommendation: TraceForge (Candidate A).** It fills the clearest gap (browser networking, request lifecycle, schema validation, developer tooling), is genuinely useful every week, is feasible frontend-only with honest CORS limits, and demonstrates skills no other project in the portfolio shows. Flowboard is a good second choice if you specifically want graph/canvas evidence; OpenAtlas overlaps existing data-heavy work.

---

## 4. Recommended project: TraceForge — MVP scope

**In scope (MVP):**
- Request builder: method, URL, query params, headers, body (JSON/text), timeout, cancel.
- Request runner with typed lifecycle state machine (`idle → building → sending → done | aborted | error`), duration and size; honest CORS/network/HTTP error classification.
- Collections (folders + saved requests) and environments (variables with `{{var}}` interpolation; secret values masked in UI, excluded from history and exports).
- Bounded request history (e.g., 200 entries) with secret redaction.
- OpenAPI 3 JSON import for common operations (GET/POST with params/body schema) → requests.
- JSON Schema response validation (Ajv) with pass/fail list of errors.
- Response inspector: status, headers, pretty/raw body, virtualised JSON tree, JSON path filter.
- Response diff: compare two history responses (headers/body summary + JSON diff).
- Mock response scenarios for offline demos.
- Import/export collections + environments as validated JSON; CSV not required.
- Keyboard shortcuts + command palette for actions; dark/light theme.
- Local-first IndexedDB storage; optional public-API presets that work without keys (e.g., httpbin-style, JSONPlaceholder) clearly labelled as third-party.

**Out of scope (avoid):**
- No backend/proxy/CORS bypass; clearly explain CORS and that the target server must allow the origin.
- No OAuth flows, cloud sync, team sharing, paid API key vault.
- No GraphQL/WebSocket/gRPC in MVP; REST/JSON only.
- No AI assistant features.
- No real-time dashboards/charts; no file upload multipart in MVP (or only if time allows).

---

## 5. Architecture sketch

```mermaid
flowchart LR
  UI[React UI: builder, inspector, collections] --> ST[Workspace store]
  ST --> RUN[RequestRunner: fetch + AbortController]
  RUN -->|typed lifecycle events| ST
  RUN -->|Response| VAL[Schema validation worker: Ajv]
  VAL --> ST
  ST --> IDB[(IndexedDB: collections, envs, history, settings)]
  ST --> DIFF[Pure JSON diff engine]
  UI --> ED[CodeMirror 6 editor]
```

---

## 6. Suggested phases

0. Environment + architecture decisions (CORS behaviour, fetch vs XHR timing, storage schema).
1. Foundation: Vite + React + TS strict, tokens, shell, command palette, theme.
2. Request builder + RequestRunner state machine + response inspector (mockable).
3. Collections, environments with variable interpolation and secret redaction; IndexedDB persistence.
4. History, diff, JSON Schema validation worker, OpenAPI import.
5. Mock scenarios, export/import validation, keyboard shortcuts, accessibility.
6. Tests: unit (parser, interpolation, state machine, diff, redaction), integration (mocked fetch), Playwright E2E, axe.
7. Docs, screenshots, deployment (GitHub Pages sub-path or provider with headers), final report.

---

## 7. Testing strategy

- Unit: URL/query/header parsing, `{{variable}}` interpolation, secret redaction in history/export, request state machine transitions, abort/timeout handling, JSON diff, Ajv validation wrapper, OpenAPI import validation, import file validation.
- Integration: RequestRunner with mocked `fetch`; store persistence with `fake-indexeddb`.
- E2E: Playwright with `page.route()` mocking external APIs; flows: build request → send → inspect → validate → save → reload → export/import; CORS/error states; keyboard; axe scans; responsive.

---

## 8. Expected portfolio value

Shows browser networking mastery, explicit lifecycle state machines, editor UX with CodeMirror, schema validation, security-minded secret handling, validated import/export and local-first persistence — a developer tool that contrasts with PulseGrid’s monitoring dashboard, DiffLens’ diff reviewer and WorkNest’s collaboration workspace.

---

## 9. Next step

Review this recommendation. If accepted, open a new session and paste [NEXT_PROJECT_MASTER_PROMPT.md](NEXT_PROJECT_MASTER_PROMPT.md) as the build brief. Do not reuse the PulseGrid repository.
