# Rules: FlowForge

> Binding for everyone (people and AI agents) working in this repo. If code and this file disagree, fix one of them in the same change.

## 1. Dev rules (non-negotiable)

1. **No secrets in git.** Not in code, `.env.prod`, tests, docs or commit messages. Passwords are generated at first boot; the OpenAI key comes from the runtime environment (`OPENAI_API_KEY`).
2. **No live client data.** Demo data only (Appendix A of the SRS). No Amnex code or assets.
3. **The AI never writes BPMN, DMN or forms.** It returns a Process Model; deterministic code generates everything else.
4. **AI conditions are untrusted.** Every condition passes `ConditionParser` (comparisons joined by `&&`/`||`) before it becomes an engine expression. Never widen the grammar to allow method calls, brackets or `${}`.
5. **Authorise on the server.** Every endpoint declares its roles (`@PreAuthorize`). The UI hides what a role cannot do, but never enforces it.
6. **Maker ≠ checker.** Nobody approves their own version (DB constraint + service check).
7. **Deployment portal contract:** only `frontend` publishes `${PORT}`; every Dockerfile has a non-root `USER` and a `HEALTHCHECK`; services bind `0.0.0.0`; no `eval()`. Run `node scripts/check-deploy.mjs` before every push.
8. **Every change is versioned and audited.** New version per generate/chat/edit; `audit_event` row for each action.
9. **Commit only when asked**; never commit `.env`, keys or build output. Branch off `main` for features.

## 2. General principles

- **Demo path first.** Anything not on the 5-step jury demo waits until the demo works end to end on the server.
- **Deploy early, deploy often.** A small working stack on the server beats a large one on a laptop.
- **Plain language for officers.** Error and status text is written for a Section Officer, not a developer ("Site inspection has nobody assigned").
- **Deterministic where possible.** Same input → same output (BPMN, hashes, diffs).
- **Fail soft.** AI down → keep the user's text and say so; no key → sample model.
- **Small, tested increments.** Each feature ships with at least one test of its main path.

## 3. Technology and coding standards

### C# (workflow-service)
- .NET 10 LTS, ASP.NET Core minimal APIs, nullable enabled. Records for API shapes; constructor (primary-constructor) injection.
- Folders by responsibility (`Model`, `Engine`, `Services`, `Api`, `Data`); the model and engine stay free of I/O.
- Dapper + Npgsql with parameters only (never string-built SQL). One migration file per schema change (`Data/Sql/NNN_name.sql`);
  never edit an applied migration.
- A transaction around every action that writes more than one table.
- Rule violations throw `ConflictException` / `ForbiddenException` / `BadRequestException` with a plain-language message;
  the middleware returns `{ "message": … }`.
- Tests: xunit, run inside `docker build` (a failing test fails the image). The executor and test runner are covered
  without a database.

### Python (ai-service)
- Python 3.13, FastAPI, Pydantic v2, httpx. AI-only responsibilities.
- Type hints everywhere; Pydantic models are the contract with the workflow service.
- Never log request headers, keys or full prompts with user data; log sizes, timings, error codes.
- Tests with pytest; mock the OpenAI HTTP call; one manual live test per prompt change.

### TypeScript (frontend)
- Angular 21 standalone components, signals, `OnPush`, zoneless; built-in control flow (`@if`, `@for`); `strict` TypeScript and strict templates.
- Pages are lazy routes (`app.routes.ts`); bpmn-js loads only with the diagram.
- A component input must not be named `id` (Angular also sets it on the host element, which duplicates the id).
- **UX4G only** for UI (see `Design.md`): `ux4g-web-components` via npm, full class composition (base + variant + size), tokens instead of raw hex/px.
- All API calls through `api()` in `auth.ts` (adds and refreshes the token).
- Same-origin URLs only (`/api`, `/auth`); no hard-coded hosts.

### Containers
- Multi-stage builds; pin base image tags; non-root `USER`; `HEALTHCHECK`; `.dockerignore` per service.
- Shell scripts `#!/bin/sh` + `set -eu`, LF line endings (`.gitattributes`).

### Naming
- REST: `/api/v1/<plural-noun>`; JSON camelCase except the Process Model (snake_case `name_en`, `label_gu` …).
- PM ids: process key `snake_case`, step ids `camelCase`; roles `UPPER_SNAKE`.

## 4. Project structure rules

- New backend feature → new package under `com.flowforge.workflow.<feature>` with its controller, service and tests.
- New table → Flyway migration + entry in SRS §5 data model.
- New frontend screen → `frontend/src/pages/<Screen>.tsx`; shared pieces in `src/components/`.
- Docs: Word deliverables in `Documentation/`; living project context in the six root `.md` files. Update `Task.md` and `Memory.md` at the end of each work session.
