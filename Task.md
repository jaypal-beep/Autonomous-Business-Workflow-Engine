# Tasks: FlowForge

> Deadline **19 Dec 2026, 11:00 PM** (live on server). Status: `[x]` done · `[~]` in progress · `[ ]` to do · `[!]` blocked.
> Update at the end of every work session; mirror the summary in `Memory.md`.

## Phase 0: Discovery and documentation (17 Dec)
- [x] Read and analyse use case brief (UC05)
- [x] Doc 01 Problem statement and solution (Word)
- [x] Doc 02 SRS: FR/NFR, use cases, data model, traceability (Word)
- [x] Doc 03 UX research: personas, pain points, journeys, user flows, IA (Word)
- [x] Project context files: PRD, Architecture, Rules, Design, Task, Memory

## Phase 1: Foundation and first deploy (17 Dec)
- [x] Verify Spring Boot 4.2 + Flowable 8 compatibility (risk A-02); superseded by the .NET rewrite
- [x] Repo skeleton to portal rules (compose, `${PORT}`, non-root, healthchecks, `.env.prod`)
- [x] Database with generated secrets; Keycloak realm (roles + groups)
- [x] `scripts/check-deploy.mjs` quality-gate pre-flight (passing)
- [!] Push to Git repository: **waiting for repo URL**
- [!] First deploy on portal: **needs repo URL + how to set `OPENAI_API_KEY` secret**
- [ ] Create demo users in Keycloak (maker, approver, clerk, inspector, fire officer)

## Phase 2: Generate and refine (17–18 Dec)
- [x] Process Model types (C# + Pydantic)
- [x] ModelValidator (V-01..V-12) + safe ConditionParser
- [x] BpmnGenerator with layout; routing tests (now xunit, see below)
- [x] Generate API (`POST /api/v1/processes/generate`, `GET /{key}/latest`)
- [x] OpenAI Structured Outputs client; EN + GU + refine live-tested (7 Python tests)
- [x] Brand palette + UX4G theme tokens (`frontend/src/theme.css`)
- [x] Adopt UX4G in frontend: package, theme, shell, workflows list, New workflow form (`Design.md` §8)
- [x] Workflow screen: bpmn-js diagram, lifecycle stepper, Steps + Checks tabs, light/dark
- [x] Diagram layout: skip-branches route around steps (no-crossing test)
- [x] **Backend rewritten in ASP.NET Core 10** (team request): same API; own executor instead of Flowable; xunit tests in `docker build`
- [x] **Frontend rewritten in Angular 21** (team request): same screens, routes, UX4G; React kept in `archive/`
- [x] Conversation panel (refine by chat) on the workflow screen
- [x] Refine endpoint (`POST /{key}/refine`) using `current_model`
- [x] Changes list after each change + History tab with restore (undo)
- [ ] Prompt tweak: add explicit "Rejected" end where process allows rejection

## Phase 3: Test, approve, deploy (18 Dec)
- [x] Forms per step from PM, plus decision answers no form collects (FormResolver)
- [x] Test run: cases derived from the rules (main path + each boundary), path per case, pass/fail
- [x] Send for approval with note; approver sees diagram, steps, checks, test run
- [x] Approve / return with remarks (maker ≠ checker, API + DB)
- [x] Go live: record deployment, previous live version replaced, running applications pinned
- [x] Task inbox, task form, services (apply), my applications
- [ ] **Build and run the .NET service in Docker** (not possible on this PC): first `docker build` shows any compile error
- [ ] End-to-end run on the server: generate → test → approve → live → apply → tasks → finished

## Phase 4: Harden and submit (19 Dec, feature freeze 6 PM)
- [ ] Gujarati UI labels (reviewed by a native speaker)
- [ ] Accessibility pass (keyboard, focus, contrast, UX4G checklist)
- [ ] SonarQube + Trivy scans clean
- [ ] Test report, architecture note, deployment guide (Documentation/)
- [ ] Rehearse jury demo ×3 on the live server
- [ ] Revoke the OpenAI key shared in chat after the event
