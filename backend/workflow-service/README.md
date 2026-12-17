# workflow-service

ASP.NET Core (.NET 10 LTS) Web API for FlowForge: versions and checks of workflows, test runs, maker-checker approval,
go-live, and the live applications with their task inbox. Open `FlowForge.sln` in Visual Studio 2022 (17.14+) or later.

| Folder | What is in it |
| --- | --- |
| `src/FlowForge.Api/Controllers` | One controller per area. Routes are the same paths the web app calls (`/api/v1/...`). |
| `src/FlowForge.Api/Contracts` | Request bodies. |
| `src/FlowForge.Api/Common` | Keycloak sign-in, role names, input checks, errors and the error middleware. |
| `src/FlowForge.Api/Model` | Process Model, checks (V-01..V-12), safe decision rules, BPMN generator, change list. |
| `src/FlowForge.Api/Engine` | The executor that runs a Process Model, and the in-memory test runner. |
| `src/FlowForge.Api/Services` | Business logic the controllers call. |
| `src/FlowForge.Api/Data/Sql` | Database migrations, applied in order on start. |
| `tests/FlowForge.Api.Tests` | Unit tests (xunit). They run inside `docker build`. |

## Run locally

Needs the .NET 10 SDK, PostgreSQL on `localhost:5432` and Keycloak on `localhost:8080/auth` (for example the compose
stack). Settings live in `appsettings.json`; `appsettings.Development.json` points them at `localhost`. The database
password is never in a file in git: set it once as a user secret.

```
cd src/FlowForge.Api
dotnet user-secrets set db_password <your-local-password>
dotnet run --launch-profile http
```

The API listens on `http://localhost:8081`, which is where the Angular dev server (`npm start`) sends `/api`.
In Development the API description is at `/openapi/v1.json`, and `FlowForge.Api.http` has ready-made requests.

## Tests

```
dotnet test tests/FlowForge.Api.Tests
```
