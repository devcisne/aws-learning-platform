# TODO (Pinned) — `apps/web/src/app/quiz/attempt/[attemptId]` Refactor Plan

Completed ✅

## Why this exists

The current attempt page is functionally correct but structurally overloaded:

- too many responsibilities in one component
- high local state coordination cost
- harder scanability and future change safety

This plan defines a controlled refactor aligned with `docs/engineering-playbook.local.md`.

---

## Goals

1. Split orchestration from rendering.
2. Keep route file thin.
3. Use React Query for async server actions (`submit answer`, `finish attempt`).
4. Remove `sessionStorage` dependency from attempt bootstrap.
5. Improve readability, maintainability, and testability.

---

## Locked conventions for this refactor

- Server/async state: `@tanstack/react-query`
- Ephemeral UI state: `useState`
- `useReducer`: only if complexity remains high after extraction
- DTO naming: request/response contracts only
- Shared types first: check/use `packages/types` before creating local types
- Attempt bootstrap source of truth: API by `attemptId` (not browser storage)

---

## Bootstrap architecture (locked)

- `attemptId` route param is canonical.
- Attempt page must fetch attempt data from API as source of truth.
- `sessionStorage` is not required for correctness and should be removed from this flow.
- React Query query cache handles client-side continuity.

---

## Proposed target structure

- `apps/web/src/app/quiz/attempt/[attemptId]/page.tsx`
  - thin route wrapper only
- `apps/web/src/app/quiz/attempt/[attemptId]/quiz-attempt-client.tsx`
  - compose views/hooks, no heavy business logic
- `apps/web/src/app/quiz/attempt/[attemptId]/use-quiz-attempt-session.ts`
  - session bootstrap + local UI state + React Query mutations
- `apps/web/src/app/quiz/attempt/[attemptId]/quiz-question-card.tsx`
  - question/options rendering
- `apps/web/src/app/quiz/attempt/[attemptId]/quiz-feedback-panel.tsx`
  - immediate answer feedback rendering
- `apps/web/src/app/quiz/attempt/[attemptId]/quiz-summary.tsx`
  - final summary/review rendering

---

## Execution batches (approval gate after each)

### Batch 0 — Read endpoint contract foundation
- Add/confirm backend read endpoint:
  - `GET /quiz-attempts/:id`
- Endpoint should return attempt metadata + question payload + current answer state needed for rendering/resume.
- Add/update shared request/response contracts in `packages/types` if needed.

### Batch A — Session orchestration hook extraction
- Create `use-quiz-attempt-session.ts`
- Move from page into hook:
  - API-backed bootstrap query
  - selection state operations
  - navigation state (`currentIndex`)
  - error partitioning (fatal bootstrap vs action errors)
- Keep behavior unchanged

Status: ✅ Completed

### Batch A.1 — Web BFF fetch route
- Add/confirm web BFF route for attempt read:
  - `GET /api/quiz-attempts/[id]`
- Align auth refresh/error mapping patterns with existing quiz-attempt routes.

### Batch B — React Query mutation alignment
- Move `submit answer` and `finish attempt` actions to `useMutation`
- Keep API helpers in `apps/web/src/lib/quiz-api.ts`
- Ensure UI continues to reflect pending/error/success states correctly

Status: ✅ Completed

### Batch C — Presentational split
- Extract:
  - `quiz-question-card.tsx`
  - `quiz-feedback-panel.tsx`
  - `quiz-summary.tsx`
- Keep components presentational and prop-driven

Status: ✅ Completed

### Batch D — Thin route/client wrappers
- Convert `[attemptId]/page.tsx` into thin wrapper
- Add `quiz-attempt-client.tsx` as composition shell

Status: ✅ Completed

Verification:
- `apps/web/src/app/quiz/attempt/[attemptId]/page.tsx` is now a thin wrapper that resolves params and renders `QuizAttemptClient`.
- `apps/web/src/app/quiz/attempt/[attemptId]/quiz-attempt-client.tsx` is the composition shell for the attempt UI.

### Batch E — Hardening + parity checks
- Confirm behavior parity for:
  - load state
  - missing/invalid attempt from API
  - answer submit flows
  - finish flow and summary rendering
  - unauthenticated messaging

Status: ✅ Completed

### Batch E.1 — Remove legacy storage handoff
- Remove attempt payload write/read reliance tied to quiz-start -> quiz-attempt navigation.
- Ensure direct navigation to `/quiz/attempt/[attemptId]` works without prior tab state.

Status: ✅ Completed

### Batch F — Build + docs update
- Run:
  - `pnpm --filter @aws-learning-platform/types build`
  - `pnpm --dir apps/api build`
  - `pnpm --dir apps/web build`
- Update this doc status/checklist when done

Status: ✅ Completed

---

## Verification checklist

- [x] Route file is thin and easy to scan
- [x] Orchestration logic is isolated in custom hook
- [x] Attempt bootstrap is API-backed by `attemptId`
- [x] Submit/finish actions are handled via React Query mutations
- [x] Immediate feedback UX still works per question
- [x] Finish summary/review still renders correctly
- [x] Direct URL navigation works without any `sessionStorage` dependency
- [x] Build passes across touched workspaces

---

## Out of scope

- Timer/exam simulation UX changes
- Scoring policy changes
- Ticket 5 progress dashboard work
