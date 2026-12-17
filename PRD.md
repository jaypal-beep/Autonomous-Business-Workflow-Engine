# PRD: FlowForge, Autonomous Business Workflow Engine

> Sarjan 2.0 · UC05 · SARJAN-2027-T01-UC05 · Working name "FlowForge" (placeholder)
> Detailed sources: `Documentation/01-Problem-Statement-and-Solution`, `02-Software-Requirements-Specification` (FR/NFR IDs), `03-UX-Research-Personas-Flows-IA` (personas, PP-IDs).
> Deadline: **19 Dec 2026, 11:00 PM**, live on the hackathon server.

---

## 1. Product overview

FlowForge lets a government officer **describe a service process in plain English or Gujarati** and get a **working, approved, deployable workflow**: a BPMN 2.0 diagram, the forms for each step and the decision rules. The AI drafts; deterministic code builds and checks; a human approves.

```
Describe → Generate → Check → Refine by chat → Test run → Send for approval → Go live → Applications flow
```

Key idea: the AI produces a typed **Process Model (PM)** JSON. BPMN, forms and rules are generated from the PM by ordinary code, so output is always valid, reviewable and identical for the same input.

## 2. Problem statement

Turning a new government order (G.R.) or service rule into a running digital workflow takes **7–11 days and 3–4 hand-offs** today: the officer writes a note, an IT team interprets it, a developer models BPMN by hand, and changes go round the loop again. Nothing is tested before go-live, approvers sign off on diagrams they cannot read, and every small rule change (e.g. "fire NOC for shops above 500 sq ft") restarts the cycle.

Officers who know the process cannot change it; developers who can change it do not know the process.

## 3. Target users

| Persona | Role in product | Main need |
|---|---|---|
| **P1 Rakesh Patel**, Section Officer | Process Owner (maker): **primary user** | Describe and change workflows without IT; see what changed |
| **P2 Meera Desai**, Deputy Municipal Commissioner | Approver (checker) | Understand and safely approve a change in under 10 minutes |
| **P3 Imran Shaikh**, Licence Clerk | Participant | A clear task inbox with the right form and time limit |
| **P4 Nisha Joshi**, IT Cell | Administrator | Roles, policies and audit without code changes |
| **P5 Kunal Mehta**, Developer | Integrator / support | Standard BPMN and APIs, no lock-in |

Personas are proto-personas (no real interviews yet), see Doc 03 §9.

## 4. Goals

| Goal | Measure (target) |
|---|---|
| G1 Officer-led workflow creation | Description → checked draft in **≤ 30 s**; first-time-valid models **≥ 80 %** |
| G2 Safe change | Every change shows a diff; maker-checker enforced; **0** self-approvals |
| G3 Confidence before go-live | Test run of ≥ 5 cases before approval; all must pass |
| G4 Fast approval | Approver decides in **≤ 10 min** from review pack |
| G5 Bilingual | English + Gujarati input; Gujarati labels on steps and forms |
| G6 Live and secure | Deployed on hackathon server, sign-in required, clean scans, no secrets in git |

Business outcome: process change from **~7–11 days to ~40–60 minutes**.

## 5. Core features: MVP

Priority uses MoSCoW. IDs map to the SRS.

| # | Feature | Priority | SRS | Status |
|---|---|---|---|---|
| F1 | Sign-in, roles (Process Owner, Approver, Participant, Admin, Auditor) | Must | FR-011 | Built (Keycloak) |
| F2 | Describe process in English/Gujarati → Process Model via AI | Must | FR-001 | Built (OpenAI, live-tested) |
| F3 | Checks: structure, roles, time limits, safe conditions | Must | FR-004 | Built (12 rules) |
| F4 | PM → BPMN 2.0 with diagram layout | Must | FR-002 | Built, engine-tested |
| F5 | Design Studio: diagram view (bpmn-js), checks panel, chat | Must | FR-003 | Next |
| F6 | Chat refinement + version diff ("Changes") + undo | Must | FR-005 | AI side built |
| F7 | Forms per step from PM (JSON Schema) | Must | FR-006 | Planned |
| F8 | Test run: simulate 5 cases, show path per case | Must | FR-008 | Planned |
| F9 | Send for approval → review pack → approve / return with remarks | Must | FR-007 | Planned |
| F10 | Go live: deploy to engine, version pinning for running applications | Must | FR-009 | Planned |
| F11 | Task inbox for participants; complete a test application | Must | FR-010 | Planned |
| F12 | Audit log of every action | Should | FR-012 | Tables ready |
| F13 | Policy packs (e.g. Urban Licensing rules) | Could | FR-014 | Later |
| F14 | DMN decision tables editor | Could | FR-013 | Later |

### Jury demo (must work end to end)

1. Sign in as Process Owner. 2. Describe the trade-licence process → diagram + checks. 3. Chat "add fire NOC for shops over 500 sq ft" → diff. 4. Test run 5 cases. 5. Approver reviews, approves, goes live; a test application flows through the inbox.

### Out of scope for MVP

Payments, citizen portal, SMS/e-mail, DigiLocker, real department data, multi-tenant admin UI, mobile app.
