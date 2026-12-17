# Backend handoff: `GET /api/v1/insights`

> **Status: built.** `InsightsController` / `Services/InsightsService.cs`, the two process-list fields below, and the
> Master admin endpoints (`AdminController` / `Services/AdminService.cs`, tables in `Data/Sql/003_admin.sql`).

**For:** backend (workflow-service). **From:** frontend. **Why:** the Overview now shows the KPIs the SRS asks for
(FR-016 and screen S-10): time to go live, first-pass validity, deployments and rejections, plus recent activity.
The frontend type is `Insights` in `frontend/src/app/core/api.ts`.

No new tables are needed: everything comes from `001_core.sql`.

## Contract

`GET /api/v1/insights` · roles `PROCESS_OWNER, APPROVER, ADMIN, AUDITOR` (same as `AppRoles.Readers`) · read-only.

```json
{
  "scope": "OWN",
  "configTime": { "medianHours": 1.6, "targetHours": 2 },
  "firstPass": { "passed": 6, "total": 7 },
  "deployments30d": 4,
  "rejections30d": 1,
  "processes": [
    { "key": "birth_certificate", "name": "Birth Certificate", "configHours": 1.4, "lastDeployedAt": "2026-12-15T10:35:00Z" },
    { "key": "trade_licence", "name": "Trade Licence", "configHours": null, "lastDeployedAt": null }
  ],
  "activity": [
    { "at": "2026-12-17T09:30:00Z", "actor": "Meena Shah", "action": "approved", "target": "Birth Certificate v4", "detail": "Looks right." }
  ]
}
```

Field names are camelCase, like the other controllers.

## Rules

| Field | How to compute it |
|---|---|
| `scope` | `OWN` when the caller is a process owner without `ADMIN`: every number then covers only `process.owner_id = caller`. Otherwise `ALL`. |
| `processes[].configHours` | Hours from the process's first version (`min(process_version.created_at)`) to its **first** `deployment.deployed_at`. `null` if it has never gone live. |
| `processes[].lastDeployedAt` | Latest `deployment.deployed_at` for any version of the process. `null` if never. |
| `configTime.medianHours` | Median of the non-null `configHours` values in scope. `null` if none. |
| `configTime.targetHours` | `2` (SRS business goal: 2 hours or less). Could later come from a policy. |
| `firstPass` | Over versions with `cause = 'GENERATE'` in scope: `total` = those with a `validation_report`; `passed` = those whose **first** report has `status = 'PASSED'`. |
| `deployments30d` | Rows in `deployment` with `deployed_at` in the last 30 days. |
| `rejections30d` | Rows in `approval_request` with `status = 'RETURNED'` (or your rejected status) and `decided_at` in the last 30 days. |
| `activity` | Latest 8 `audit_event` rows in scope, newest first. `actor` is the display name (fall back to `actor_id`), `action` is a short lower-case verb phrase (`approved`, `sent for approval`, `made live`, `returned`, `drafted`), and `target` is a readable name such as `Trade Licence v2`. Owners see events on their own processes; admins and auditors see all. |

## Process list: two more fields

The Workflows page (SRS S-02, FR-016) shows the owner and the last deployment. Please add two fields to each row of
`GET /api/v1/processes` (snake_case, like the existing fields there):

| Field | Source |
|---|---|
| `owner` | Display name of `process.owner_id` (fall back to the id). |
| `last_deployed_at` | Latest `deployment.deployed_at` over the process's versions, or `null`. |

The page also shows the status `RETIRED` (SRS §9, `DEPLOYED → RETIRED`) under its own filter, so return retired
processes in the list with that status rather than leaving them out.

## Master admin

The Master admin screens call `/api/v1/admin/*` (stats, users, roles, departments, policies, ai-settings, audit),
ADMIN only. Policies (`maxSlaDays`, `maxTotalDays`, `gujaratiNames`) and the AI "most steps" limit are checked on every
new version (codes P-01..P-04). The AI model choice is passed to the AI service, and Gujarati input can be turned off.
"Suggest fixes" is saved but nothing uses it yet.
