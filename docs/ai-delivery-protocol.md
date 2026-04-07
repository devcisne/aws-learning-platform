# AI Delivery Protocol

> Drop-in project policy for human + AI collaboration.
> This document defines how work is planned, approved, implemented, validated, and documented.
> It is written to be readable by humans and directly interpretable by AI assistants.

---

## 1) Purpose

This protocol exists to enforce a reliable delivery workflow where:

1. work is **planned before coding**,
2. implementation is executed in **small, reviewable batches**,
3. developer approval is required between batches,
4. documentation remains synchronized with code,
5. quality is validated before completion.

This protocol is mandatory for all non-trivial feature work.

---

## 2) Roles and responsibilities

### Developer (human)
- Owns final architecture and product decisions.
- Approves ticket scope and each execution batch.
- Resolves ambiguities and priorities.

### AI assistant
- Proposes clear implementation plans.
- Executes only approved scope.
- Stops after each batch for review.
- Updates docs and status checkpoints continuously.
- Explicitly calls out tradeoffs and deviations.

---

## 3) Core operating rules (MUST / MUST NOT)

### MUST
- MUST produce or update a ticket plan before implementation.
- MUST define explicit scope and out-of-scope per ticket.
- MUST split execution into incremental batches (`Batch A`, `Batch B`, ...).
- MUST stop after each batch and request developer approval.
- MUST apply TDD by default for domain/business logic, API behavior changes, and bug fixes.
- MUST run relevant verification before handoff.
- MUST update status docs at ticket boundaries.

### MUST NOT
- MUST NOT silently change scope.
- MUST NOT execute multiple unapproved batches in one step.
- MUST NOT merge behavior-changing logic without automated test coverage.
- MUST NOT skip validation/build checks when code changes.
- MUST NOT leave docs stale relative to implementation state.

---

## 4) Required project documents

Every project using this protocol MUST maintain:

1. **Master implementation plan**
   - Recommended path: `docs/implementation-plan.local.md`
   - Defines roadmap, phases, ticket list, current status, and next ticket.

2. **Per-ticket plan/record**
   - Recommended path: `docs/ticket-XX-<slug>.md`
   - Defines objective, scope, batches, verification, and completion state.

3. **Engineering conventions/playbook**
   - Recommended path: `docs/engineering-playbook.local.md`
   - Defines coding preferences and non-functional conventions.

---

## 5) Master implementation plan requirements

The master plan MUST include:

1. Project objective and MVP boundary
2. Scope include/exclude summary
3. Architecture baseline
4. Ticket roadmap (`Ticket 1..N`) with status checkboxes
5. Ticket execution protocol (batch + approval model)
6. Documentation index
7. Current status snapshot:
   - current ticket (or planning target)
   - next ticket
   - blockers

The master plan MUST be updated:
- when a ticket starts,
- when a ticket completes,
- when scope or sequence changes.

---

## 6) Per-ticket document requirements

Each ticket document MUST include the sections below:

1. **Status** (`Planned`, `In Progress`, `Implemented`)
2. **Objective**
3. **Full implementation checklist**
4. **Incremental execution batches**
5. **Scope**
   - in scope
   - out of scope
6. **Contracts / data shape** (API, DTOs, entity impact as relevant)
7. **Validation and error handling expectations**
8. **Verification checklist (Definition of Done)**
   - MUST explicitly state test strategy (TDD-required or TDD-waived with reason)
9. **Risks and mitigations**
10. **Rollback notes**
11. **Handoff / next step**

If recommendations/scoring/heuristics are involved, the ticket MUST also define:
- explicit calculation logic,
- ordering/tie-break strategy,
- fallback behavior.

---

## 7) Batch execution protocol (approval-gated)

For each ticket:

1. Plan all batches up front (`Batch A`, `Batch B`, ...).
2. Execute exactly one batch.
3. Report:
   - what changed,
   - files touched,
   - tests added/updated (including regression tests where relevant),
   - validation performed,
   - known risks/questions.
4. Pause and request developer approval.
5. Continue only after explicit approval.

Batch completion report format SHOULD be:
- **Batch**: `<Batch Name>`
- **Changes**: bullet list
- **Tests**: added/updated + Red->Green summary (or explicit TDD waiver)
- **Validation**: commands + outcome
- **Notes**: decisions/deviations
- **Awaiting approval**: yes

---

## 8) Definition of Done (global quality gates)

A ticket is done only when all are true:

1. Agreed scope is fully implemented.
2. Relevant builds/tests pass.
3. Tests cover changed behavior (or approved waiver documented for non-behavioral changes).
4. Bug fixes include regression tests.
5. Manual behavior checks for changed flows are complete.
6. Documentation is updated (ticket + master plan).
7. Next step/handoff is explicit.

Recommended validation commands (customize per project):
- type/shared packages build
- backend build
- frontend build
- targeted tests for changed modules

---

## 9) Test-Driven Development (TDD) Policy

### Default posture
- TDD is the default for non-trivial behavior changes.

### TDD is REQUIRED for
1. Domain/business logic
2. API request/response behavior
3. Scoring/recommendation/filtering/aggregation rules
4. Bug fixes (must include regression test)

### TDD may be WAIVED for
1. Documentation-only changes
2. Config/build-script changes with no behavior impact
3. Purely visual UI adjustments (style/layout/text only)
4. Low-risk scaffolding with no runtime behavior

Waiver rule:
- Any TDD waiver MUST be explicitly documented in batch notes with rationale.

### Required cycle for TDD-scoped work
1. Red: add failing test for expected behavior
2. Green: implement minimal code to pass
3. Refactor: improve structure while keeping tests green

---

## 10) Fallback and no-data behavior policy

Any user-facing feature with derived/aggregated output MUST define fallback behavior explicitly:

1. No data / insufficient data case
2. Over-restrictive filters case
3. Transient backend error case
4. Unauthorized case

Expected output strategy MUST specify:
- when to return empty-success vs error,
- exact user-facing message intent,
- CTA guidance for recovery.

---

## 11) Change control and deviation policy

Any deviation from plan or conventions MUST be documented in handoff:

1. what deviated,
2. why,
3. tradeoff,
4. rollback/migration path.

No silent deviations.

---

## 12) AI response contract (instruction for assistants)

When asked to plan work, the AI MUST:
- gather relevant repository context first,
- propose concrete sections and batches,
- identify assumptions and open questions,
- ask for approval before implementation.

When asked to implement work, the AI MUST:
- execute only approved batch scope,
- keep changes minimal and coherent,
- run validation relevant to touched areas,
- summarize and pause for approval.

When asked for status, the AI MUST provide:
- current ticket status,
- latest completed batch,
- pending batch,
- blockers,
- immediate next action.

---

## 13) Quick start for a new repository

1. Add this file at: `docs/ai-delivery-protocol.md`
2. Create:
   - `docs/implementation-plan.local.md`
   - `docs/engineering-playbook.local.md`
   - first ticket doc `docs/ticket-01-<slug>.md`
3. Start work only after Ticket 01 includes full batch plan and DoD.
4. Enforce approval-gated batch progression from the first ticket onward.

---

## 14) Recommended file naming conventions

- Master plan: `docs/implementation-plan.local.md`
- Conventions: `docs/engineering-playbook.local.md`
- Tickets: `docs/ticket-XX-<feature>.md`
- Refactor plans/TODOs: `docs/todo-<feature>.md`

These names are recommendations; the protocol remains valid if equivalent files exist under different names.
