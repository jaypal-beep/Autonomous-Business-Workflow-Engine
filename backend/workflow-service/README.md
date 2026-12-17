# workflow-service

ASP.NET Core (.NET 10 LTS) API for FlowForge: versions and checks of workflows, test runs, maker-checker approval,
go-live, and the live applications with their task inbox.

- `src/FlowForge.Workflow/Model`: Process Model, checks (V-01..V-12), safe decision rules, BPMN generator, change list.
- `src/FlowForge.Workflow/Engine`: the executor that runs a Process Model, and the in-memory test runner.
- `src/FlowForge.Workflow/Data/Sql`: database migrations, applied in order on start.
- `tests/FlowForge.Workflow.Tests`: unit tests (xunit). They run inside `docker build`.

Run the tests without Docker (needs the .NET 10 SDK):

```
dotnet test tests/FlowForge.Workflow.Tests
```
