# Backend: what is still pending for the new frontend

> **Status (17 Dec 2026): all items below are built**, including Priority 3. Tested end to end against PostgreSQL;
> unit tests in `PolicyTests.cs`. Where the build differs from this note:
>
> | Item | What was built / decided |
> |---|---|
> | 1 Claim | 409 "Already claimed by {name}" only for officers of the same team; anyone else gets 404, so names don't leak. |
> | 2 Track | History texts use the actions the API writes: `START` → "Applied", `COMPLETE_TASK`, `CLAIM_TASK`. |
> | 3 Save model | Limits in `Model/ManualEdit.cs`. Also: workflow name 2–200 characters, Gujarati step name up to 120. |
> | 4 Roles | FR-004.3 warning is check `V-13` (skipped for `APPLICANT`, the citizen). Re-checking drafts (`Checks.RecheckDraftsAsync`) runs after role, policy, policy-rule, "most steps" and group changes; a version that now fails goes back to Draft. |
> | 5 Edit person | With Keycloak, only the department can change here; a role or group change gets 409 "Roles for this person are managed in Keycloak…". |
> | 7 Policy pack | Rules live in `Services/Checks.cs`. P-LIC-01/02 apply to workflows whose key or name mentions licence/license; P-LIC-03 applies when a form field or rule mentions a fee; P-LIC-04 looks for a notice step (SMS, letter, notify…) before an end named reject/refuse; P-LIC-05 replaces the old `P-04` total-days check and reads `maxTotalDays`. |
> | 8 Calendar | Due dates count working days in Indian time (UTC+5:30). |
> | P3 Audit IP | Stored per request (`Common/ClientAddress.cs`). Behind a local proxy it reads "172.20.18.40 via 127.0.0.1". |
> | P3 AI | Temperature and the timeout are sent to the AI service; usage comes from the new `ai_call` table (tokens only when the provider reports them). |

For: backend (FlowForge.Api, `backend/workflow-service`) · From: frontend · Checked against `dev` at `65f632e` · 17 Dec 2026

I compared every API call in `frontend/src/app/core/api.ts` with the routes in `Controllers/*.cs`.
**Everything the frontend already used works.** The redesigned screens call **9 endpoints that don't exist yet** (plus one field, item 10), plus
**3 small additions to existing responses**. Until they exist, those screens fall back as follows:

- tasks: navigate without claiming;
- tracker: shows only the text from the "Now at" line;
- the other screens show "not available yet".

Nothing breaks, but these features are missing in the demo.

Shared rules for all of it (same as the rest of the API):

- Check permissions on the server (`[Authorize(Roles = …)]`).
- Every change writes an audit event: `Audit.WriteAsync`, GR-05.
- Errors are `{ message }` with 400/403/404/409, in plain words. The UI shows `message` as is.
- JSON is camelCase.
- Ids in URLs: task and application ids are GUIDs (`{id:guid}`); user ids are the **username** (`AdminUserView.Id`).

---

## Already done (no action)

| Item | Where |
|---|---|
| Process list `owner`, `last_deployed_at` | `ProcessRow` in `Views.cs` |
| Tasks `createdAt`, `dueAt`, `overdue`, `assignee` | `TaskItem` in `Views.cs` |
| `GET /admin/stats/users/roles/departments/policies/ai-settings/audit`, `POST users`, `POST users/{id}/access`, `PUT policies`, `PUT ai-settings` | `AdminController` |
| `GET /api/v1/insights` | `InsightsController` |
| `GET /applications/mine`, `/services`, `/approvals`, all process routes except `PUT model` | the controllers |

---

## Priority 1: demo flows (please do these first)

### 1. `POST /api/v1/tasks/{id:guid}/claim` (My tasks → "Claim")

- **Who:** an officer whose groups include the task's `candidate_group`.
- **Body:** none. **Returns:** the `TaskItem`.
- **Code:** `TasksController` + a new `ApplicationService.ClaimAsync(taskId, user, groups)`:

```sql
update app_task set assignee = @user
where id = @id and status = 'OPEN' and assignee is null and candidate_group = any(@groups)
returning id;
```

- 0 rows:
  - if the task is already assigned to this user, return 200 (claiming twice is fine);
  - if someone else has it, **409** "Already claimed by {name}.";
  - otherwise **404**.
- Audit: `CLAIM_TASK`, entity `APPLICATION`, `entity_id` = reference, `version_id` = task version.
- `InboxAsync` already shows claimed tasks to their assignee and hides them from the group. No change there.

### 2. `GET /api/v1/applications/{id:guid}` (Citizen services → "Track")

- **Who:**
  - the applicant (`application.started_by`);
  - officers who have or had a task on it;
  - ADMIN and AUDITOR.
  - Anyone else gets 404.
- **Returns:**

```json
{
  "id": "…", "reference": "TL-2026-00003", "processName": "Trade Licence",
  "startedAt": "…", "finished": false, "endedAt": null,
  "steps": [
    { "id": "apply", "name": "Apply", "nameGu": "અરજી", "role": "APPLICANT", "status": "done", "at": "…", "by": "Priya Joshi" },
    { "id": "scrutiny", "name": "Document scrutiny", "nameGu": "…", "role": "CLERK", "status": "now", "at": "…", "by": null },
    { "id": "approve", "name": "Approval", "nameGu": "…", "role": "SECTION_OFFICER", "status": "next", "at": null, "by": null }
  ],
  "history": [ { "at": "…", "who": "Amit Desai", "text": "Completed Document scrutiny" } ]
}
```

- **How to build `steps`** (with `ModelAsync` and `app_task`, as in `MineAsync`):
  - `done`: tasks with `status = 'DONE'`, ordered by `completed_at`. `at` = `completed_at`; `by` = `app_user.name` of `completed_by`.
  - `now`: tasks with `status = 'OPEN'`. `at` = `created_at`.
  - `next`: the user steps still ahead. Walk the model from the open step(s) through `FlowList` in BFS order. Skip steps already listed, skip service tasks and end events, and stop at 6. For a gateway, follow the default flow, or the first flow if there is no default.
  - `name` / `nameGu` / `role` come from the step in the PM.
- **`history`:**

```sql
select … from audit_event where entity = 'APPLICATION' and entity_id = @reference order by at
```

  `who` = the user's name; `text` = a short sentence per action (`START_APPLICATION` → "Applied", `COMPLETE_TASK` → "Completed {step name}", `CLAIM_TASK` → "Picked up {step name}").

### 3. `PUT /api/v1/processes/{key}/model` (Workflow studio → click a step on the map, edit, "Save as vN")

- **Who:** `AppRoles.Owner`.
- **Body:** `{ "model": <ProcessModel> }`. **Returns:** `VersionView` (same as refine and restore).
- **Code:** in `VersionService`, copy `RestoreAsync`:

```csharp
public async Task<VersionView> SaveManualAsync(string key, ProcessModel model, string user, CancellationToken ct)
{
    await using var c = await db.OpenConnectionAsync(ct);
    await using var tx = await c.BeginTransactionAsync(ct);
    await EditableModelAsync(c, key, tx);                       // 409 if submitted/frozen (GR-03)
    var pm = model with { Key = key };                          // the workflow keeps its identity
    var saved = await SaveAsync(c, tx, pm, "MANUAL", user, await KnownRolesAsync(c, tx));
    await TurnAsync(c, tx, saved, "ASSISTANT", $"Edited by hand as version {saved.Number}.", "en", null);
    await tx.CommitAsync(ct);
    return await ViewAsync(c, saved, "saved", []);
}
```

- Before saving, refuse these with **400** (don't trust the browser):
  - 1–60 steps;
  - every step name 2–80 characters;
  - `slaDays` 0–90;
  - every `role` known in `role_catalogue` (active);
  - every flow's `source`/`target` exists;
  - one start, at least one end.
- `SaveAsync` already runs `ModelValidator` + `PolicyCheck`, so the new version gets its issues as usual.
- Make sure the `cause` column and any `CHECK` constraint accept `MANUAL`. The UI shows it as "Edited by hand".

---

## Priority 2: Master admin (SRS FR-015, UC-08, FR-004.3)

All ADMIN only, on `AdminController` (`/api/v1/admin`).

### 4. Role catalogue: `GET business-roles`, `PUT business-roles/{code}` (Users & roles → "Role catalogue" tab, "Add role")

The table `role_catalogue` already exists and is seeded.

- **GET returns:**

```json
[ { "code": "CLERK", "nameEn": "Clerk", "nameGu": "કારકુન", "active": true, "users": 3 } ]
```

  `users` =

```sql
select count(*) from app_user where active and @code = any(groups)
```

- **PUT body:** `{ code, nameEn, nameGu, active }`. Insert if the code is new; otherwise update `name_en`, `name_gu` and `active`. **Returns:** the row with `users`.
- **Checks:**
  - `code` matches `^[A-Z][A-Z0-9_]{1,39}$`, is unique, and can't be renamed;
  - `nameEn` is 2–80 characters;
  - `nameGu` is optional, up to 120 characters.
- Audit: `CHANGE_ROLE` with `{ from, to }`.
- `KnownRolesAsync` already reads active codes, so a new role works in validation immediately (FR-015 acceptance).
- **FR-004.3 warning:** in `ModelValidator`, a step role that is active but has `users = 0` should be a **warning**: "No one holds the role {name}". An unknown role stays an error.
- **UC-08 postcondition:** after a role change, mark existing DRAFT/CHECKED versions as needing re-validation. Simplest: re-run `ModelValidator` on the latest editable version of each process. Or store a `revalidate` flag the studio can show.

### 5. Edit a person's access: `PUT users/{id}` + `groups` in the list (Users & roles → pencil on a person)

- **Add `Groups` to `AdminUserView`** (it's already in `app_user.groups`). The People table shows roles from it:

```csharp
public sealed record AdminUserView(string Id, string Name, string? Email, string[] Roles, string[] Groups, string? Department, DateTime? LastActive, bool Active);
```

- **PUT body:** `{ "roles": ["PARTICIPANT"], "groups": ["CLERK","SECTION_OFFICER"], "department": "Licensing" }`
  - `department` is the department **name**, or empty for none; same as `POST users`.
  - **Returns:** `AdminUserView`.
- **Checks:**
  - at least one role from the 5 realm roles;
  - every group is an active `role_catalogue` code;
  - the department exists.
  - An admin can't remove their own `ADMIN` role (409).
- **Local sign-in:** update `app_user`.
- **Keycloak:** realm roles and groups live in Keycloak (UC-08 "synchronised with Keycloak groups"). Either call the Keycloak admin API, or update `app_user` and return 409 "Change roles in Keycloak for this person". The UI shows the message. Also update `app_user` so the list stays right.
- Audit: `CHANGE_ACCESS` with `{ from, to }`.

### 6. Departments: `POST departments`, `PUT departments/{id}` (Departments → "Add department", pencil)

- **Body:** `{ "id": null | "3", "name": "Town Planning", "nameGu": "…", "headUser": "meena" }`. `headUser` = a username. **Returns:** `DepartmentView`.
- **Checks:**
  - name 2–80 characters, unique per tenant (409 on duplicate);
  - `nameGu` optional, up to 120 characters;
  - `headUser` is an existing active user.
- Audit: `ADD_DEPARTMENT` / `CHANGE_DEPARTMENT`.

### 7. Policy pack: `GET policy-pack`, `PUT policy-pack/{code}` (SLA & policies → "Policy pack" tab)

The table `policy_rule` already exists **but is empty**, and `PolicyCheck` doesn't read it.

- **Seed** the demo pack (SRS §8.2) in a new `004_policy_pack.sql`:

| code | description | severity |
|---|---|---|
| P-LIC-01 | Licence processes must contain a document-verification step before any approval. | ERROR |
| P-LIC-02 | Licence processes must contain an inspection step. | ERROR |
| P-LIC-03 | Applications with fee > ₹5,000 require approval at Deputy Commissioner level or above. | ERROR |
| P-LIC-04 | Rejection paths must notify the applicant with a reason. | WARNING |
| P-LIC-05 | Overall SLA must not exceed the statutory maximum configured for the service. | WARNING |

  `expression` can be `{ "check": "P-LIC-01" }` and point to a C# check by code. That's fine for the hackathon.
- **GET returns:**

```json
{ "name": "Urban Licensing", "rules": [ { "code": "P-LIC-01", "description": "…", "severity": "ERROR", "active": true } ] }
```

- **PUT body:** `{ code, description, severity, active }`. Only `severity` (ERROR | WARNING) and `active` change from the UI; keep `description` unless it's 10–300 characters. **Returns:** the rule.
- **Apply it:** `PolicyCheck.Validate` should run the active rules from `policy_rule` with their stored severity.
  - Rule 03 can use the fee/role conditions in the PM.
  - Rule 05 can reuse `maxTotalDays`.
  - SRS FR-004.4 acceptance: "the demo pack catches a missing inspection step".
- Audit: `CHANGE_POLICY_RULE` with `{ from, to }`. Flag drafts for re-validation as in item 4.

### 8. Working calendar: `GET sla-calendar`, `PUT sla-calendar` (SLA & policies → "Working calendar" tab)

- Store it in `app_setting` under key `sla_calendar`, the same pattern as `Settings.AiAsync`.
- **Shape:**

```json
{ "workingDays": [1,2,3,4,5,6], "holidays": [ { "date": "2027-01-26", "name": "Republic Day" } ] }
```

  `0` = Sunday … `6` = Saturday. Default: Mon–Sat, no holidays.
- **PUT checks:**
  - at least one working day, values 0–6, no duplicates;
  - holiday `date` is a valid `YYYY-MM-DD` and unique;
  - `name` 2–80 characters;
  - at most 100 holidays.
- **Use it:** when a task is created, `due_at` = created + `slaDays` **working days** (skip non-working days and holidays) instead of calendar days. The PM assumption in the SRS says "Working days exclude Sundays and public holidays".
- Audit: `CHANGE_SLA_CALENDAR`.

---

### 9. `GET /api/v1/audit` for auditors (S-09, SRS API table: "Query audit trail · ADMIN, AUDITOR")

- Auditors now get an **Audit log** link. The page calls `GET /api/v1/audit`; admins keep using `GET /api/v1/admin/audit`.
- Add a small controller with `[Authorize(Roles = "ADMIN,AUDITOR")]` that returns the same `List<AuditLine>` (`AdminService.AuditAsync`). Read-only; no write routes.
- Until it exists, an auditor sees "Couldn't load Master admin" on that page.

### 10. `applicationId` on `TaskItem` (S-07 "instance tracker" on the task screen)

- The task page now shows a **Progress** card from `GET /api/v1/applications/{id}`, but `TaskItem` has no application id.
- Add `Guid ApplicationId` to `TaskItem` in `Services/Views.cs` (the inbox query already selects `t.application_id`), so it reaches `GET /api/v1/tasks` and `GET /api/v1/tasks/{id}`.
- The frontend reads it as optional `applicationId`. Until then only the applicant's own tasks show progress (matched by reference); officers see none.
- `TrackAsync` already lets officers with an open team task read the application, so no access change is needed.

### 11. Richer form fields (FR-002.1: select, textarea, checkbox, min/max/format)

- `FormField` has only `key`, `label_en`, `label_gu`, `type`, `required`. FR-002.1 also asks for choice lists and min/max/format checks.
- Suggested optional additions: `options` (list of `{value, label_en, label_gu}` for `select`), `min`, `max`, `pattern`. Allow types `select`, `textarea`, `checkbox` in the AI prompt and in `Coerce`.
- The Forms tab already draws `textarea` and `checkbox`; it will show options and limits once they exist.
- **New (frontend done):** the Forms tab now offers these types: `text`, `textarea`, `email`, `phone`, `pincode`, `number`, `date`, `boolean`, `checkbox`, `file`. `Coerce` already stores the extra ones as text (its `default` branch), so they work today. The task page checks the format before sending; please add the same check in `Coerce` so a direct API call can't skip it:
  - `email`: `^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`
  - `phone`: Indian mobile, 10 digits starting 6–9, after removing spaces, `-`, and a leading `+91` or `0`
  - `pincode`: `^[1-9]\d{5}$`
  - `checkbox`: the UI sends the string `"Confirmed"` when ticked, nothing when not
  - Also add `textarea`, `email`, `phone`, `pincode`, `checkbox` to the AI's allowed types (`ai-service/app/models.py` and `llm.py`) so Forge AI can use them.

### 12. "Time to go live" shows "< 6 min" (Overview, SRS S-10 headline KPI)

- `InsightsService.GetAsync` rounds `config_hours` to 0.1 h, so anything under 6 minutes comes back as `0`. Round to 0.01 h (or send minutes) so the card can show e.g. "4 min".
- The only live workflow (Trade Licence v1) was seeded and deployed within seconds of being created, so its time is about 0. For the demo, take a workflow through the real path (forge → check → test → approve → go live) so the median shows a real value.

## Priority 3: small additions to existing responses (all optional, the UI hides what's missing)

| Response | Add | Used for |
|---|---|---|
| `AuditLine` (`GET admin/audit`) | `int? Version`, `string? Ip`. Your query already selects `v.number as version`; add `a.ip`. Also fill `audit_event.ip` in `Audit.WriteAsync` from `HttpContext.Connection.RemoteIpAddress`, or `X-Forwarded-For` behind the proxy. | Audit detail + CSV export (FR-013 "who, when, what, version and IP") |
| `AiSettingsView` (`GET/PUT admin/ai-settings`) | `double? Temperature` (0–1), `int? TimeoutSec` (5–120). Add both to `AiPrefs` and `AiChange` and pass them to the AI service. | AI settings rows "Creativity" and "Wait for a reply" (FR-015 "model, temperature, timeouts") |
| `AiSettingsView` | `Usage? Usage` = `{ calls, tokens, avgSeconds, failed }` for the last 30 days, from the AI call log if you have one | "Last 30 days" panel (persona P4, observability) |

---

## How to check quickly

1. Sign in as an officer (e.g. Amit Desai). My tasks → **Claim** on a group task: it shows "You" and moves to Assigned to me. A second claim by another officer gets 409.
2. Sign in as the applicant (Priya Joshi). Citizen services → **Track**: green done steps, orange current step, history.
3. Process owner (Rakesh Patel). Open Trade Licence, click a step on the map, change the name, **Save as vN**: a new version with cause "Edited by hand".
4. Admin (Nisha Rao).
   - **Users & roles:** the Role catalogue tab lists the roles; add `TOWN_PLANNER`; edit Amit and give him that role; the count goes to 1.
   - **Departments:** add one.
   - **SLA & policies:** the Policy pack shows P-LIC-01…05; turn P-LIC-05 off. Add a holiday in Working calendar.
   - **Audit log:** shows each change, with version and IP in the detail.

Detailed notes on items 1–3 are also in `docs/handoff/insights-api.md`. This file is the up-to-date list.
