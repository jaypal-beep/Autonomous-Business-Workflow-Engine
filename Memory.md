# Memory: FlowForge

> Running context for whoever (person or agent) picks this up next. Newest first in each section.
> Last updated: **17 Dec 2026**

## Current status

- **Phase:** 3 complete in code. Full loop built: generate → refine by chat → test run → send for approval → approve/return → go live → apply → task inbox → finished.
- **17 Dec, team request:** workflow-service rewritten in **ASP.NET Core 10** (own Process-Model executor instead of Flowable) and frontend rewritten in **Angular 21**. Old versions in `archive/`.
- **.NET code has never been compiled:** no .NET SDK on this PC. It was reviewed line by line (one real bug found and fixed: a C# `?:` turned whole numbers into double). The first `docker build` compiles it and runs the xunit tests.
- **Not yet deployed.** Blocked on: Git repo URL from the team, and how the portal sets a secret env var (`OPENAI_API_KEY`).
- **Containers never run locally:** this PC has no Docker. First real container test is the first portal deploy.
- Angular frontend: production build clean; every screen checked in the dev preview (owner, approver, clerk, applicant; light/dark; 375 px). No Keycloak/Postgres locally, so the real sign-in path runs first on the server.

## Completed tasks

- Angular 21 frontend (standalone, signals, zoneless, hash routes): Workflows, New workflow, Studio (diagram, steps, checks, test run, history + restore, AI chat, send for approval, approve/return, make live), Approvals, My tasks, task form (fields from the model), Services + My applications, role-based landing.
- ASP.NET Core 10 workflow-service: same API; Model (validator, conditions, BPMN, diff, test cases, form resolver), Engine (executor, simulator), Services (versions, lifecycle, applications), Keycloak JWT, migrations; xunit tests in the Docker build.
- Frontend rebuilt on UX4G 3.4.0 + brand theme: navbar (desktop + mobile menu), workflows table with status tags, New workflow form (textarea, language select, validation, spinner), workflow screen (breadcrumb, lifecycle stepper, alerts, tabs, bpmn-js diagram, steps table). Light/dark + 375 px checked; 0 unknown UX4G classes; deploy check passes.
- BpmnGenerator: a same-row edge that skips columns now routes above the steps (was drawn through Fire NOC); new test asserts no edge crosses a step (28 Java tests).
- Brand palette researched and decided: Chakra Navy (primary), Kesari Saffron (secondary), Sutra Violet (tertiary) as full UX4G ramps in `frontend/src/theme.css`; all WCAG AA checks pass (Design.md §3).
- UX4G review: verified class/token names against `ux4g-web-components@3.4.0`; wrote `Design.md` with component plan.
- Six context files created (PRD, Architecture, Rules, Design, Task, Memory).
- OpenAI integration: gpt-4.1, Structured Outputs (strict schema), 1 retry, fallback to sample model; live results EN 7.7 s, GU 6.4 s, refine 7.5 s, all valid.
- Generate API saves version + validation report + conversation + audit in one transaction.
- BpmnGenerator + ModelValidator + ConditionParser; 27 Java tests incl. real Flowable routing (800 sq ft → Fire NOC; 300 → skip; incomplete docs → back to applicant).
- Repo skeleton passing portal checklist; `scripts/check-deploy.mjs`.
- Spring Boot 4.2 + Flowable 8.0.0 verified (needs `flowable-spring-boot-starter`, the split starters fail on DMN configurator classes).
- Docs 01–03 in `Documentation/` (Word).

## In progress

- Waiting on user: repo URL, portal secret support, OpenAI approved-AI confirmation.
- Next: first Docker build of the .NET service (fix any compile error it shows); Keycloak demo users; end-to-end run on the server.

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 17 Dec | nginx (frontend) is the single public entry; proxies `/api`, `/auth` | Portal allows exactly one `${PORT}` |
| 17 Dec | Kong, Kafka, Valkey, MinIO, Vault deferred | Not needed for demo; one-port portal; time |
| 17 Dec | Secrets generated at first boot into `ff-secrets` volume | `.env.prod` is committed |
| 17 Dec | AI returns Process Model only; code generates BPMN | Validity, determinism, safety |
| 17 Dec | Strict condition grammar before engine expressions | JUEL can call methods: AI output is untrusted |
| 17 Dec | Default model gpt-4.1 (switchable via `OPENAI_MODEL`) | 6–8 s, reliable structured output |
| 17 Dec | Brand theme: Chakra Navy / Kesari Saffron / Sutra Violet; status colours stay UX4G | Trust + Ashoka Chakra 'wheel = flow'; saffron = forge/energy; violet = AI; full 50–950 ramps because dark theme uses step 300 |
| 17 Dec | UX4G via npm `ux4g-web-components@3.4.0` | Node project; contract §0.6 order |
| 17 Dec | Hash routing (`#/`, `#/new`, `#/w/{key}`) | No server rewrite rules needed behind nginx; Keycloak redirect stays `/` |
| 17 Dec | bpmn-js NavigatedViewer, lazy-loaded, wheel-pan off | Read-only diagram for now; keeps page scroll; list page stays light |
| 17 Dec | Dev-only `preview.html` with fixtures from the real generator | No Docker/Keycloak locally; lets us check UI visually |
| 17 Dec | Backend in ASP.NET Core 10 instead of Java/Spring (team request) | Team preference; brief deviation recorded in Architecture §2 |
| 17 Dec | Own Process-Model executor instead of Flowable | No mature .NET BPMN engine in time; PMs are single-token; BPMN XML still generated for display/export |
| 17 Dec | Frontend in Angular 21 (LTS) instead of React (team request) | Team preference; Angular 22 needs Node ≥ 24.15 and this PC has 24.14 |
| 17 Dec | Preview stub via `fileReplacements` (preview config only) | Keeps fixtures out of production builds by construction |

## Gotchas (environment)

- Group policy blocks Python venvs: install test deps with `pip install --target <scratch>` and set `PYTHONPATH`.
- No .NET SDK locally (don't try to install: group policy). C# is verified only by `docker build` (compiles + runs xunit).
- Node is 24.14: Angular 22 refuses it; stay on Angular 21 / TypeScript 5.9 (`@angular/build` 21 rejects TS 6).
- Dapper maps records by constructor: column count, order and types must match exactly (alias snake_case columns).
- PowerShell runs in Constrained Language Mode: Word automation via VBScript (`cscript`) instead.
- A Word window of the user's may hold `Documentation/*.docx` open; never kill Word processes you did not start.
- Saffron hue is 6° from UX4G Warning: never use secondary for status.
- UX4G 3.4.0 has **no** `ux4g-chip*` classes (contract says Chip exists); use `ux4g-tag-*`.
- UX4G dark tokens switch on `data-mode="dark"`, not `data-theme` (docs say data-theme): set both (`src/theme-mode.ts`).
- UX4G runtime: rewrites textarea counters and cancels clicks on dropdown list rows. See Design.md §8 G-3/G-4.
- bpmn-js pans on mouse wheel by default: when testing in a browser, don't scroll with the pointer over a diagram unless wheel-pan is disabled.
- Angular: an input named `id` also lands on the host element (duplicate ids). Use `fieldId`.
- C#: `cond ? (long)x : (double)y` is typed double; box with `(object)` when the branches differ.

## Open questions

1. Git repo URL for the portal.
2. Can the portal inject a secret env var? If not: file in `ff-secrets` volume via one-off command.
3. Is OpenAI on the hackathon's approved-AI list?
4. ~~UX4G theme~~ decided 17 Dec (brand palette).
5. How do we read the generated Keycloak admin password on the server (shell or logs)?
