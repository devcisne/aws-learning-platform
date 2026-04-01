# Engineering Playbook (Local)

> Project-specific coding preferences and guardrails.
> Purpose: reduce decision drift and keep implementation style consistent.

## 1) Decision hierarchy (must-follow)

When proposing implementation options, use this priority:

1. **Prefer existing stack and installed packages first**
2. **Prefer repo conventions over generic alternatives**
3. **Prefer maintainability/readability over “quick patch” velocity**
4. **Introduce new patterns/libraries only with explicit justification**

When alternatives exist, proposals should be ranked as:
- Best for this repo now
- Acceptable fallback
- Avoid (with reason)

---

## 2) Frontend state management policy (locked)

- **Server/async state**: use `@tanstack/react-query`
  - Queries/mutations own async state where possible.
- **Ephemeral UI state**: use `useState`
  - Example: current index, selection toggles, modal open/close.
- **`useReducer`**:
  - Use only if local transitions remain complex after extraction into a custom hook.
  - Not default.

---

## 3) Component and file architecture

- Route files should be **thin wrappers**.
- Orchestration/interaction logic should be in **custom hooks**.
- Rendering should be split into **small presentational components**.
- Avoid “god components” that mix:
  - bootstrap/loading concerns
  - async mutation orchestration
  - many local states
  - large conditional rendering branches

---

## 4) TypeScript and handler conventions

### Handler return types
- API route handlers should use explicit return types where practical.
  - Example: `export const POST = async (...): Promise<NextResponse> => { ... }`
- Shared/public utility functions should prefer explicit return types.

### DTO naming convention
- `Dto` suffix is reserved for **request/response contract objects**.
  - Examples:
    - `StartQuizAttemptRequestDto`
    - `StartQuizAttemptResponseDto`
    - `SubmitQuizAttemptAnswerRequestDto`
- Do not use `Dto` suffix for internal-only helper types unless they are true contracts.

### Shared types first policy
- Before creating local/domain-specific types, first check `packages/types` for an existing shared contract.
- If the type is used across app boundaries (web/api or multiple packages), define it in `packages/types`.
- Keep local-only types local only when they are truly feature-internal and not shared.

### Helper reuse-first policy
- Before creating a new helper function, first check existing shared utility locations:
  - local app helpers in `apps/*/src/lib`,
  - cross-workspace helpers in `packages/utils`.
- Reuse existing helpers when behavior matches.
- If behavior is close but not exact, prefer extending/refactoring the existing helper over creating a parallel duplicate.
- Create a new helper only when there is a clear semantic or boundary difference.
- When adding a new helper where overlap exists, include a short rationale in the PR/commit notes.

### Arrow function preference
- Prefer arrow functions in web/client code and utility modules.
- Keep Nest class methods in idiomatic class-method style unless there is a clear reason otherwise.

### Declarative mapping over repetitive conditionals
- Prefer **declarative object mapping/helpers** when logic is repetitive field-by-field plumbing.
- Avoid long chains of `if (...)` used only to copy/set/normalize many optional keys.
- Use map/helper/composition patterns for common transformations:
  - request/query/body shaping,
  - response normalization,
  - config/value projection between layers.
- Keep `if/else` branching for true control-flow decisions, not routine key assignment.

Example direction:
- Less preferred: many repeated key checks and manual assignments.
- Preferred: one mapping object + helper that filters/transforms defined values.

---

## 5) Refactor protocol

For non-trivial refactors:

1. Plan first (ticket/notes)
2. Execute in explicit batches (`Batch A`, `Batch B`, ...)
3. Pause after each batch for review/approval
4. Preserve behavior unless behavior change is explicitly in scope

Verification per meaningful batch:
- Run relevant builds before handoff.

---

## 6) Quality gates (Definition of Done)

- Readable responsibilities by file/component
- Predictable state transitions
- Clear error-state strategy (fatal bootstrap vs recoverable action errors)
- No avoidable monolithic client files
- Build passes for touched workspaces

---

## 7) Deviation policy

If deviating from this playbook:
- call it out explicitly,
- explain tradeoffs,
- provide rollback/migration direction.

No silent deviations.

---

## 8) Living document policy

- Update when conventions are explicitly agreed.
- Keep rules concise and practical.
- Prefer stable policy over one-off preferences.
