# Architecture: FlowForge

> Companion to `PRD.md` and SRS §4–5. Keep this file in step with `docker-compose.prod.yml`.

## 1. High-level architecture

```
                       Browser (Angular + UX4G)
                                 │  one origin, port ${PORT}
                                 ▼
               ┌──────────── frontend (nginx, unprivileged) ────────────┐
               │  /            → Angular app (static)                   │
               │  /api/*       → workflow-service:8081                  │
               │  /auth/*      → keycloak:8080                          │
               └───────────────┬───────────────────────┬────────────────┘
                               │                       │
                  ┌────────────▼───────────┐   ┌───────▼────────┐
                  │ workflow-service       │   │ keycloak       │
                  │ ASP.NET Core 10 (.NET) │◄──┤ OIDC, roles,   │
                  │ own Process-Model exec │JWKS│ groups (/auth) │
                  └──┬──────────────┬──────┘   └───────┬────────┘
                     │ REST         │ JDBC             │ JDBC
              ┌──────▼──────┐  ┌────▼──────────────────▼────┐
              │ ai-service  │  │ database: PostgreSQL 18    │
              │ Python 3.13 │  │  flowforge (app + runtime) │
              │ FastAPI     │  │  keycloak                  │
              └──────┬──────┘  └────────────────────────────┘
                     │ HTTPS (Structured Outputs)
                     ▼
               OpenAI API (gpt-4.1)   ← approved-AI status to confirm
```

All services share one internal Docker network. Only `frontend` publishes a port.

### Core flow: generate

```
UI ──POST /api/v1/processes/generate──► workflow-service
     1. load role catalogue (DB)
     2. ──POST /v1/generate {description, language, roles}──► ai-service ──► OpenAI (strict JSON schema)
     3. ◄── Process Model (validated by Pydantic, 1 retry on invalid)
     4. ModelValidator: 12 rules (V-01..V-12) incl. safe-condition grammar
     5. BpmnGenerator: PM → BPMN 2.0 XML + diagram layout (deterministic)
     6. save process_version, validation_report, conversation_turn, audit_event (one transaction)
UI ◄── { version, status, issues[], model, bpmnXml }
```

Refinement uses the same call with `current_model`, so the AI edits rather than regenerates.

### Trust boundaries

| Boundary | Control |
|---|---|
| Browser → API | Keycloak JWT on every `/api` call; roles checked server-side (`@PreAuthorize`) |
| AI output → engine | AI never writes BPMN; conditions must match a strict comparison grammar before becoming engine expressions |
| Maker → checker | `approval_request` DB constraint: checker ≠ maker |
| Secrets | Generated at first boot into internal `ff-secrets` volume; API key from runtime env; nothing in git |

### Workflow runtime (FlowForge executor)

- Each live application is pinned to the version that was live when it started (`application.version_id`).
- From a step, the executor follows connections until it reaches a **user task** (a row in `app_task`, then it waits) or an **end**.
  Automatic steps pass through. A **decision** takes the first connection whose rule holds, else the one with no rule.
- Applicant steps are assigned to the person who started the application; officer steps go to their Keycloak group.
  Due date = created + `sla_days`.
- Rules use the safe grammar in `Conditions.cs` (comparisons joined by `&&`/`||`). They are evaluated directly, never compiled.
- **Test run**: the same executor runs in memory over cases derived from the rules (main path, then each variable flipped
  across its boundary). The result is stored; only a passing version can be sent for approval.
- **Lifecycle**: Checked → Tested → Pending approval → Approved → Live. Maker ≠ checker (API + DB constraint).
  Going live marks the previous live version Replaced; running applications finish on their own version.

## 2. Technology stack

| Layer | Brief mandates | Used | Notes |
|---|---|---|---|
| Frontend | React + TypeScript | Angular 21.2 (LTS), TS 5.9, standalone components + signals, zoneless | **Deviation at team request (17 Dec)**: Angular instead of React. UX4G `ux4g-web-components@3.4.0`; bpmn-js 18 for diagrams. React version kept in `archive/frontend-react/` |
| Core services | Java 25, Spring Boot 4 | ASP.NET Core, .NET 10 LTS, minimal APIs, Dapper + Npgsql | **Deviation at team request (17 Dec)**: .NET instead of Java. No Python in core services. Java version kept in `archive/workflow-service-java/` |
| Workflow engine | Flowable/Camunda-compatible BPMN | Own executor of the Process Model (`Engine/Executor.cs`), state in PostgreSQL | No mature .NET BPMN engine fits the timeline. Standard BPMN 2.0 XML is still generated from every version (diagram + export to BPMN tools). Single token, no parallel branches (Process Models have none) |
| AI | Python 3.13 / FastAPI, approved AI | FastAPI 0.128, OpenAI gpt-4.1 | Fallback to sample model if no key |
| Database | PostgreSQL 18 | postgres:18-alpine | Embedded SQL migrations run at start (`Data/Sql/NNN_*.sql`, `schema_migrations`) |
| Identity | Keycloak | Keycloak 26.8 | Realm `flowforge`, PKCE public client |
| Gateway | Kong / APISIX | nginx reverse proxy | **Deviation**: portal allows one port; nginx is the single entry. Kong deferred |
| Messaging / cache / files / secrets | Kafka, Valkey, MinIO, Vault | not yet | **Deferred**: not needed for MVP demo; documented as future |
| Containers | Docker / K8s / Helm | Docker Compose (portal) | Helm later |
| Quality | SonarQube / Trivy | `scripts/check-deploy.mjs`, unit tests | Run Sonar/Trivy before submission |

## 3. Folder structure

```
Hackethon_2.0/
├── PRD.md · Architecture.md · Rules.md · Design.md · Task.md · Memory.md
├── README.md
├── docker-compose.prod.yml        # portal entry; only frontend publishes ${PORT}
├── .env.prod                      # non-secret settings (portal renames to .env)
├── .gitattributes · .gitignore
├── scripts/
│   └── check-deploy.mjs           # quality-gate pre-flight
├── Documentation/                 # Word deliverables (00–03 …)
├── database/
│   ├── Dockerfile · ff-entrypoint.sh   # generates internal passwords
│   └── init/01-create-databases.sh     # keycloak DB
├── backend/
│   ├── keycloak/                  # Dockerfile, realm-flowforge.json
│   ├── ai-service/                # FastAPI
│   │   ├── app/  main.py · llm.py · models.py · templates.py
│   │   └── tests/
│   └── workflow-service/          # ASP.NET Core 10 Web API (controllers)
│       ├── FlowForge.sln
│       ├── src/FlowForge.Api/
│       │   ├── Controllers/  Processes, Approvals, CitizenServices, Applications, Tasks, Me, Status
│       │   ├── Contracts/    request bodies
│       │   ├── Common/       Auth (Keycloak JWT), AppRoles, Input checks, Errors + error middleware
│       │   ├── Model/        ProcessModel, ModelValidator, Conditions, BpmnGenerator, ModelDiff, TestCases, FormResolver
│       │   ├── Engine/       Executor (runs a Process Model), Simulator (test runs, in memory)
│       │   ├── Services/     VersionService, LifecycleService, ApplicationService
│       │   ├── Ai/           AiClient
│       │   ├── Data/         Db helpers, migrator, Sql/001_core.sql · 002_runtime.sql
│       │   └── Program.cs · appsettings*.json · FlowForge.Api.http
│       └── tests/FlowForge.Api.Tests/   xunit, run inside `docker build`
├── frontend/                      # Angular 17.3
│   ├── Dockerfile · nginx.conf · angular.json · proxy.conf.json
│   ├── src/app/  core/ (api, auth, session, theme) · shared/ (UX4G components, diagram) · pages/
│   └── preview/  dev-only API stub + fixture (`npm run preview`)
└── archive/                       # replaced Java service and React app, not built
```
