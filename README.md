# FlowForge: Autonomous Business Workflow Engine

Sarjan 2.0 · UC05 (SARJAN-2027-T01-UC05). Describe a government process in English or Gujarati;
FlowForge drafts the BPMN workflow, forms and rules, checks them, simulates them, and deploys them
after maker-checker approval.

Requirements and design: see [`Documentation/`](Documentation/).

## Services

| Folder | Service | Tech | Internal port |
|---|---|---|---|
| `frontend/` | Web app + single public entry point (nginx) | Angular 21, TypeScript | 8080 → `${PORT}` |
| `backend/workflow-service/` | Workflows, versions, checks, test runs, approval, go-live, applications, tasks | ASP.NET Core, .NET 10 | 8081 |
| `backend/ai-service/` | Description → Process Model (AI only) | Python 3.13, FastAPI | 8000 |
| `backend/keycloak/` | Sign-in and roles (served at `/auth`) | Keycloak 26 | 8080 |
| `database/` | Application, engine and Keycloak data | PostgreSQL 18 | 5432 |

nginx routes `/api/*` to the workflow service and `/auth/*` to Keycloak, so the browser only ever
talks to one origin. The AI service and database are reachable only inside the compose network.

## Secrets

Nothing secret is committed. On first boot the database container generates random passwords into
the internal `ff-secrets` volume; other services mount it read-only. `.env.prod` holds only
non-secret settings.

## Before you deploy

```
node scripts/check-deploy.mjs
```

Checks the portal's quality-gate rules: layout, single `${PORT}`, profiles, non-root `USER` and
`HEALTHCHECK` in every Dockerfile, 0.0.0.0 binding, no hard-coded secrets, no `eval()`.

## Run locally (needs Docker)

```
PORT=8088 docker compose -f docker-compose.prod.yml --env-file .env.prod up --build
```

Then open http://localhost:8088.

## Develop without Docker

* Backend: `cd backend/workflow-service && dotnet test tests/FlowForge.Workflow.Tests` (needs the .NET 10 SDK; running the API needs PostgreSQL and Keycloak)
* AI service: `cd backend/ai-service && pip install -r requirements-dev.txt && pytest`
* Frontend: `cd frontend && npm install && npm start` (proxies `/api` and `/auth` like nginx)
* Frontend without any backend: `npm run preview`, then open `http://localhost:4200/?as=owner` (or `approver`, `clerk`, `applicant`): fixture data, no sign-in, dev-only
