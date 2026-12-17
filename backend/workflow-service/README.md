# workflow-service

ASP.NET Core (.NET 8) Web API for FlowForge: versions and checks of workflows, test runs, maker-checker approval,
go-live, and the live applications with their task inbox. Open `FlowForge.sln` in Visual Studio 2022 (17.14+) or later.

| Folder | What is in it |
| --- | --- |
| `src/FlowForge.Api/Controllers` | One controller per area. Routes are the same paths the web app calls (`/api/v1/...`). |
| `src/FlowForge.Api/Contracts` | Request bodies. |
| `src/FlowForge.Api/Common` | Sign-in (Keycloak, or local in Development), role names, input checks, errors and the error middleware. |
| `src/FlowForge.Api/Model` | Process Model, checks (V-01..V-12), safe decision rules, BPMN generator, change list. |
| `src/FlowForge.Api/Engine` | The executor that runs a Process Model, and the in-memory test runner. |
| `src/FlowForge.Api/Services` | Business logic the controllers call. |
| `src/FlowForge.Api/Data/Sql` | Database migrations, applied in order on start. |
| `tests/FlowForge.Api.Tests` | Unit tests (xunit). They run inside `docker build`. |

## Run locally

Needs the .NET 8 SDK and PostgreSQL on `localhost:5432`. Settings live in `appsettings.json`;
`appsettings.Development.json` points them at `localhost`. The database password is never in a file in git: set it
once as a user secret.

```
cd src/FlowForge.Api
dotnet user-secrets set db_password <your-local-password>
dotnet run --launch-profile http
```

The API listens on `http://localhost:8081`, which is where the Angular dev server (`npm start`) sends `/api`.

### Sign-in without Keycloak (Development only)

`appsettings.Development.json` sets `AUTH_MODE=Local`. The API then signs people in itself, with no password:

* On first start with an empty `app_user` table it adds six departments and one person per role (admin `nisha`,
  process owner `rakesh`, approver `meena`, auditor `kavita`, officers `amit`, `rohan`, `sunil`, `arjun`, applicant `priya`).
* `GET /api/public/auth-config` tells the web app the mode; it then shows a "sign in as" list
  (`GET /api/local-auth/users`, `POST /api/local-auth/sign-in`).
* Tokens are signed with a key made at start-up, so restarting the API signs everyone out.
* Roles, groups and access come from `app_user` on every request, so changes in Master admin apply at once.
* The API refuses to start with `AUTH_MODE=Local` outside the Development environment. Remove the setting, or set
  `AUTH_MODE=Keycloak`, to use Keycloak on `localhost:8080/auth` instead.

With Keycloak, people are added to `app_user` when they first sign in, and an admin can turn their access off there.
In Development the API description is at `/openapi/v1.json`, and `FlowForge.Api.http` has ready-made requests.

## Tests

```
dotnet test tests/FlowForge.Api.Tests
```
