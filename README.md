# FlowForge: Autonomous Business Workflow Engine

Sarjan 2.0 · UC05 (SARJAN-2027-T01-UC05). Describe a government process in English or Gujarati;
FlowForge drafts the BPMN workflow, forms and rules, checks them, simulates them, and deploys them
after maker-checker approval.

Requirements and design: see [`Documentation/`](Documentation/).

## Services

| Folder | Service | Tech | Internal port |
|---|---|---|---|
| `frontend/` | Web app + single public entry point (nginx) | Angular 21, TypeScript | 8080 → `${PORT}` |
| `backend/workflow-service/` | Workflows, versions, checks, test runs, approval, go-live, applications, tasks | ASP.NET Core, .NET 8 | 8081 |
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

* Backend: `cd backend/workflow-service && dotnet test tests/FlowForge.Api.Tests` (needs the .NET 8 SDK; running the API needs
  PostgreSQL). In Development the API signs people in itself (`AUTH_MODE=Local`), so Keycloak isn't needed: see
  `backend/workflow-service/README.md`.
* AI service: `cd backend/ai-service && python -m venv .venv && .venv\Scripts\pip install -r requirements-dev.txt && .venv\Scripts\pytest`,
  then run it with `.venv\Scripts\python -m uvicorn app.main:app --port 8000`. Without an OpenAI key it returns a sample workflow.
* Frontend: `cd frontend && npm install && npm start`, then open http://localhost:4200. It proxies `/api` to the API on 8081.
  With local sign-in it shows a "sign in as" list of the people in the database.
* Frontend against a teammate's API: the dev server sends `/api` to `FLOWFORGE_API` (default `http://127.0.0.1:8081`,
  see `frontend/proxy.conf.js`). In PowerShell: `$env:FLOWFORGE_API = "http://<their-ip>:8081"; npm start`. The API
  machine starts the API with `dotnet run --launch-profile http --urls http://0.0.0.0:8081` and allows port 8081
  through its firewall.
