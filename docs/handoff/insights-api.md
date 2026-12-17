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

## Manual edit on the map: `PUT /api/v1/processes/{key}/model`

Owners can now click a step on the map and edit it by hand (name, Gujarati name, role, time limit, branch labels,
add a step after, remove a step). The page sends the **whole model** and expects a `VersionView` back, exactly like
`refine` and `restore`.

```
PUT /api/v1/processes/{key}/model        [Authorize(Roles = AppRoles.Owner)]
body: { "model": { "key", "name_en", "name_gu", "steps": [...], "flows": [...] } }
200:  VersionView (the new version, with issues and changes)
```

Suggested implementation, next to `RestoreAsync` in `VersionService`:

1. `EditableModelAsync(c, key, tx)`: same lock as chat (refuse while `PENDING_APPROVAL`).
2. Force the key: `pm = req.Model with { Key = key }`.
3. `SaveAsync(c, tx, pm, "MANUAL", user, roles)`: `MANUAL` is already an allowed `cause` in `001_core.sql`.
   Validation and BPMN generation run as for any other version, so bad edits show up as issues on the new version.
4. Optional: a `TurnAsync(..., "ASSISTANT", Summary(saved.Changes), ...)` so the chat shows "Edited on the map: ...".

Limits to check on the server: 1 to 60 steps, names 2 to 80 characters, `sla_days` 0 to 90, roles from the
known role list, every flow pointing at an existing step.

## My tasks and Citizen services: two more endpoints (SRS FR-010.2, FR-010.4)

The pages already call these and fall back safely while they are missing.

**Claim a team task** (FR-010.2 "claim, complete and SLA countdown")

```
POST /api/v1/tasks/{id}/claim        PARTICIPANT, and the user must hold the task's role
200: TaskItem (same shape as GET /api/v1/tasks rows, with assignee = the user)
409: someone else claimed it first
```
Camunda: `taskService.claim(id, user)`. Until it exists the page opens the task without claiming (it treats 404/405 as "not available").

**Application tracker** (FR-010.4 "current step highlighted, history of who did what")

```
GET /api/v1/applications/{id}         the applicant who started it, or any PARTICIPANT/AUDITOR/ADMIN
200: {
  id, reference, processName, startedAt, finished, endedAt,
  steps:   [{ id, name, nameGu, role, status: "done" | "now" | "next", at, by }],   // working steps in route order
  history: [{ at, who, text }]                                                       // newest first
}
```
`steps`: the process model's userTask/serviceTask steps along the route taken so far plus the remaining main path;
`done` from historic activity instances, `now` from the active task. Until it exists the page shows the `where` text from `/applications/mine`.

Also: `GET /api/v1/tasks` should return `createdAt` and `dueAt` for every task, so the countdown bar can show how much of the time limit is used.

## Master admin: role catalogue, user roles, departments (SRS UC-08, FR-004.3, FR-015)

The Users & roles and Departments screens now call these. All are **ADMIN only**, checked on the server. Every change writes an audit event.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/admin/business-roles` | - | `[{ code, nameEn, nameGu, active, users }]`. `users` = active users holding the role. |
| `PUT /api/v1/admin/business-roles/{code}` | `{ code, nameEn, nameGu, active }` | The saved row. Creates the role if `code` is new. |
| `PUT /api/v1/admin/users/{id}` | `{ roles: string[], groups: string[], department }` | The updated `AdminUser`. |
| `POST /api/v1/admin/departments` | `{ id: null, name, nameGu, head }` | The new `Department`. |
| `PUT /api/v1/admin/departments/{id}` | `{ id, name, nameGu, head }` | The updated `Department`. |

- `AdminUser` gains `groups: string[]`, the business-role codes (CLERK, FIRE_OFFICER…) used by workflow steps. `roles` stays the access level (ADMIN, PROCESS_OWNER, APPROVER, PARTICIPANT, AUDITOR).
- Table `role_catalogue (id, tenant_id, code, name_en, name_gu, active)` as in the SRS data model. Sync `groups` with Keycloak groups.
- Server-side checks:
  - `code` matches `^[A-Z][A-Z0-9_]{1,39}$` and is unique per tenant; it can't be changed after creation;
  - `nameEn` is 2–80 characters;
  - a user needs at least one access level and a known department;
  - a department name is 2–80 characters and unique, and the head is an existing user.
- After a role change, flag existing validation reports "re-validate" (UC-08 postcondition). FR-004.3 uses this catalogue: a step role that is not in the catalogue is an error; an active role with `users = 0` is a warning.

## Master admin: policy pack, working calendar, AI and audit extras (SRS FR-013, FR-015, UC-08, §8.2)

**ADMIN only.** Every save writes an audit event. Until these exist, the page shows "not available yet" in those tabs.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/v1/admin/policy-pack` | - | `{ name, rules: [{ code, description, severity: 'ERROR'\|'WARNING', active }] }`. Seed with P-LIC-01..05 (SRS §8.2). |
| `PUT /api/v1/admin/policy-pack/{code}` | `{ code, description, severity, active }` | The saved rule. Version the change; flag existing drafts "re-validate". |
| `GET /api/v1/admin/sla-calendar` | - | `{ workingDays: number[], holidays: [{ date: 'YYYY-MM-DD', name }] }`. `0` = Sunday … `6` = Saturday. |
| `PUT /api/v1/admin/sla-calendar` | same shape | The saved calendar. Time limits (working days) use it. |

- Server-side checks:
  - at least one working day;
  - holiday dates are valid and unique;
  - names are 2–80 characters;
  - severity is ERROR or WARNING.
- **AI settings (FR-015):** `GET/PUT ai-settings` may add `temperature` (0–1) and `timeoutSec` (5–120). The page shows those rows only when the fields are present. An optional `usage: { calls, tokens, avgSeconds, failed }` covers the last 30 days (persona P4, observability §896).
- **Audit (FR-013):** each audit line may add `version` (number) and `ip`. They show in the event detail and in the CSV export. The export is built in the browser from the loaded rows.

## Master admin

The Master admin screens call `/api/v1/admin/*` (stats, users, roles, departments, policies, ai-settings, audit),
ADMIN only. Policies (`maxSlaDays`, `maxTotalDays`, `gujaratiNames`) and the AI "most steps" limit are checked on every
new version (codes P-01..P-04). The AI model choice is passed to the AI service, and Gujarati input can be turned off.
"Suggest fixes" is saved but nothing uses it yet.
