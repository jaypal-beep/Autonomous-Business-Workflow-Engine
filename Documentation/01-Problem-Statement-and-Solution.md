# 01 · Problem Statement & Solution Definition

**Project:** FlowForge: Autonomous Business Workflow Engine (working name)
**Problem ID:** SARJAN-2027-T01-UC05 · Urban / Governance BU with Data Fabric BU
**Aligned products:** Outline, Dreservoir
**SDLC stage:** Plan (Requirements) · **Date:** 17 Dec 2026 · **Status:** Draft v1

---

## 1. Problem Statement

### 1.1 Context
Government and urban-governance departments run dozens of citizen-facing processes, such as trade licences, building permissions, fire NOCs, grievances and certificates. Each one must become an **executable workflow** in a workflow engine, with the right steps, forms, decision rules, roles and approvals, before it can go live.

### 1.2 The problem
> **Business users who own a process cannot turn its description into an executable, governed workflow without a developer.**

Today the path is:

```
Process document (Word/PDF, often Gujarati)
   → Business analyst interprets it
   → Developer hand-builds BPMN, forms, rules, role mappings
   → Back-and-forth clarifications
   → Manual testing → Deployment
```

| Pain point | Effect |
|---|---|
| Manual translation from document to workflow config | **3–10 days** for each process (indicative) |
| A developer is needed for every process and every change | Developers are the bottleneck, and the backlog grows |
| Meaning is lost between process owner, analyst and developer | Wrong steps, missed approvals, rework |
| No validation before go-live | Deployment errors are found in production (not tracked today) |
| No safe way to test a process before deploying | Citizens experience the defects |
| Changes are risky and invisible | Hard to see what changed between versions or who approved it |
| Gujarati-speaking owners must route through English-speaking intermediaries | Slower, and the process is misinterpreted |

### 1.3 Who is affected
| Persona | Role | Today's pain |
|---|---|---|
| **Process Owner** (department officer) | Knows the process, defines it | Cannot configure it; depends on IT |
| **Workflow Approver** (senior officer / IT governance) | Signs off before go-live | Reviews raw XML or nothing at all; no evidence it was tested |
| **Process Participant** (clerk, inspector, citizen-facing staff) | Works on tasks in the live workflow | Gets badly designed forms and wrong routing |
| **Developer / IT team** | Builds workflows today | Spends time on repetitive configuration instead of product work |

### 1.4 Problem statement (one line)
*Department process owners need a way to turn a plain-language process description (English or Gujarati) into a validated, tested and approved executable workflow by themselves, because today that translation takes developers days to weeks, is error-prone and has no governance trail.*

---

## 2. Solution Definition

### 2.1 Solution statement
**FlowForge** is a standalone, AI-assisted workflow design studio. A process owner **describes** a process in English or Gujarati. The engine **generates** a BPMN 2.0 workflow, user-task forms and gateway decision rules. It **validates** them against the engine schema, RBAC roles and policies, lets the owner **refine** the result through chat, **simulates** it with test cases, and **deploys** it to a Camunda/Flowable-compatible engine after **maker-checker approval**.

### 2.2 How it works (end-to-end flow)

```
 ┌────────────┐   ┌─────────────┐   ┌────────────┐   ┌────────────┐   ┌────────────┐   ┌────────────┐
 │ 1 DESCRIBE │ → │ 2 GENERATE  │ → │ 3 VALIDATE │ → │ 4 REFINE   │ → │ 5 SIMULATE │ → │ 6 APPROVE  │
 │ EN / GU    │   │ BPMN+Forms  │   │ Schema·RBAC│   │ Chat + Diff│   │ Test cases │   │ & DEPLOY   │
 │ + clarify  │   │ + Rules     │   │ · Policy   │   │ Versions   │   │ SLA est.   │   │ Maker-chkr │
 └────────────┘   └─────────────┘   └────────────┘   └────────────┘   └────────────┘   └────────────┘
                                          ▲                │
                                          └── re-validate ─┘   (every change goes through validation again)
```

1. **Describe:** The owner types or pastes a description. The intent extractor finds actors, steps, decisions, documents and SLAs. If anything is ambiguous (for example "who approves if the fee is above ₹10,000?"), it asks **clarifying questions** instead of guessing.
2. **Generate:** The AI produces a structured **process model (JSON)**. Code that always gives the same output for the same input then turns that model into:
   - **BPMN 2.0 XML** (Flowable-compatible) with diagram layout
   - **JSON Schema forms** for every user task
   - **DMN decision tables** for every gateway, plus auto-generated rule tests
3. **Validate:** BPMN schema and structural checks (no dead ends, every gateway has a default path, reachable end events), **role mapping** against the RBAC catalogue, and **policy checks** (for example "a fee above X needs two-level approval" or "every licence must have an inspection step"). **Invalid workflows cannot be deployed.**
4. **Refine:** The owner types instructions such as *"Add a fire NOC step after document verification."* The change is applied, re-validated, saved as a new version and **explained in plain language with a visual diff** in ≤ 15 s.
5. **Simulate:** The owner runs test cases (happy path, rejection, rework loop, threshold breach, SLA breach) through the model. The results show the path each case took, which rules fired and the **estimated SLA**.
6. **Approve & deploy:** The maker submits the workflow. A **different** user with the Approver role reviews the diagram, the diff, the validation report and the simulation report, then approves or rejects. On approval it is deployed to the engine. Running instances stay **pinned** to their original version.

### 2.3 Scope

| Must build (Sprint) | If time permits | Not in scope |
|---|---|---|
| NL description → BPMN 2.0 | Gujarati input | Replacing the workflow engine |
| Generated forms (JSON Schema) and rules (DMN) | Diff view between versions *(we build it: the demo needs it)* | Integration with live department systems |
| Validation: schema, RBAC, policy | | Live client data |
| Chat-based refinement | | |
| Simulation run | | |
| Maker-checker approval and deployment | | |

### 2.4 Module map (DOM-01 to DOM-06)

| Module | What we build | Requirement |
|---|---|---|
| **DOM-01 NL Process Designer** | Intent extractor, clarification dialogue, Gujarati input (translate, then extract) | FR-001 |
| **DOM-02 Artifact Generator** | Model → BPMN XML, JSON Schema forms, DMN rules and rule tests | FR-001/002/003 |
| **DOM-03 Validation Engine** | XSD + structural lint, role mapping, policy rule packs | FR-004 |
| **DOM-04 Simulation Engine** | Token-walk test runner, SLA estimation | Demo step 4 |
| **DOM-05 Visual Editor & Versioning** | bpmn-js canvas, side-by-side diff, immutable version store | FR-005 |
| **DOM-06 Deployment Manager** | Maker-checker workflow, Flowable deployment adapter, instance version pinning | Demo step 5 |

### 2.5 Technology (as mandated)

| Layer | Choice |
|---|---|
| Frontend | React + TypeScript, bpmn-js, react-jsonschema-form |
| Core services | Java 25 + Spring Boot 4, embedded Flowable 7 (BPMN + DMN) |
| AI / Simulation | Python 3.13 + FastAPI, reaching the LLM only through the approved AI gateway |
| Data | PostgreSQL 18 (versions, approvals, audit log) |
| Identity | Keycloak (roles: `PROCESS_OWNER`, `APPROVER`, `PARTICIPANT`, `ADMIN`) |
| DevOps | Docker, Helm/K8s, GitLab CI or Jenkins, SonarQube, Trivy |

**Key design decision:** the LLM never writes BPMN XML directly. It produces a **typed JSON process model**, and code with fixed, repeatable output generates the BPMN, forms and DMN from it. This is what makes the ≥ 80 % valid first-pass target achievable and keeps the output auditable.

### 2.6 Success measures

| Metric | Today | Target |
|---|---|---|
| Workflow configuration time | 3–10 days | **≤ 2 hours** |
| Valid first-pass generation | N/A | **≥ 80 %** of sample descriptions |
| Developer involvement | Required | **Optional** for standard processes |
| Deployment errors | Not tracked | **0 in demo** |
| Refinement turnaround | Days | **≤ 15 s**, with explanation |

### 2.7 Acceptance criteria (Key Requirements)

| ID | The solution must | Done when |
|---|---|---|
| FR-001 | Generate a BPMN 2.0 workflow from a description | ≥ 80 % of sample set valid on first pass |
| FR-002 | Generate forms for user tasks | All forms render without errors |
| FR-003 | Generate decision rules for gateways | Generated rule tests pass |
| FR-004 | Validate workflow, roles and rules | Invalid workflow → Deploy button blocked (on the server, not only hidden in the UI) |
| FR-005 | Refine via chat | Change applied and explained in ≤ 15 s |

### 2.8 Demo storyline (Trade Licence)
1. The Process Owner types: *"A shop owner applies for a trade licence with ID proof, shop photos and a rent agreement. The clerk verifies the documents. If any are missing, the application goes back to the applicant. A health inspector visits the shop. If the fee is above ₹5,000 the Deputy Commissioner approves, otherwise the Section Officer does. The licence is issued within 15 days."*
2. The engine generates the BPMN, 4 forms and 2 decision tables, and validation turns green.
3. The owner types *"Add a fire NOC step for shops larger than 500 sq ft"*. The diff highlights the new gateway and task, with a plain-language explanation.
4. Simulation runs 5 cases: happy path, missing documents, high fee, large shop needing NOC, SLA breach.
5. The Approver logs in, reviews and approves, and the workflow is deployed. A test application then flows through the live workflow in the participant inbox.

### 2.9 Constraints & assumptions
- Standalone system with no access to or changes in Amnex product code. It connects through APIs only after selection.
- Synthetic or public data only (sample descriptions, reference workflows, simulation cases).
- Secure by default: Keycloak sign-in for everything, permission checks on the server, secrets in Vault or environment variables, clean SonarQube and Trivy scans.
- Must be live on the server by **19 Dec 2026, 11:00 PM**.
- Every SDLC stage is documented in `/docs`; this file is stage 1.

### 2.10 Key risks & mitigations
| Risk | Mitigation |
|---|---|
| LLM produces invalid or inconsistent BPMN | JSON-model approach, schema-constrained output, auto-repair loop driven by validation errors |
| Refinement exceeds 15 s | Send only the change (a patch to the model), not a full regeneration; stream the explanation |
| Gujarati extraction quality | Translate to English first, then extract; show the interpreted English back to the user for confirmation |
| Deadline | Deploy a thin end-to-end version on Day 1 and add depth afterwards |
