# TODO (Pinned) — `apps/web/src/app/quiz/start` Enterprise Migration

Implemented ✅

## Why this exists

The page has already been refactored to improve structure and safety, but we now want to align the implementation with the stack we prefer for long-term enterprise maintenance:

- TanStack Query for server state
- React Hook Form + Zod for form and validation

This document captures both:
1) what is already completed
2) the next migration plan

---

## Current status (already completed)

- [x] Next-native URL handling via server wrapper (`searchParams` -> `presetTopicId`)
- [x] UI split into dedicated client component (`quiz-start-client.tsx`)
- [x] State grouped through custom form hook/reducer
- [x] Validation/input normalization centralized (limit parsing/clamping)
- [x] Typed `ApiError` introduced in `startQuizAttempt`
- [x] Abort handling added for topic fetch
- [x] `pnpm --dir apps/web build` passes

These changes are kept as the stable baseline.

---

## Migration goals (completed)

1. Replace custom async/form state management with widely adopted libraries.
2. Reduce custom boilerplate and cognitive overhead in quiz-start flow.
3. Keep existing behavior and UX unchanged (no regressions).
4. Improve consistency and testability of validation + API error handling.

---

## Package choices (agreed)

- `@tanstack/react-query`
- `react-hook-form`
- `zod`
- `@hookform/resolvers`

---

## Proposed target architecture

### File split
- `apps/web/src/app/quiz/start/page.tsx` → server wrapper
- `apps/web/src/app/quiz/start/quiz-start-client.tsx` → client component
- `apps/web/src/app/quiz/start/use-quiz-start-form.ts` → RHF + Zod form hook
- `apps/web/src/app/quiz/start/use-exam-topics.ts` → TanStack Query wrapper for domains

### State model
- **Form state**: React Hook Form + Zod schema (`mode`, `topicId`, `limit`)
- **Server state**: TanStack Query (`domains` query + `start quiz` mutation)
- **Error model**: continue using typed `ApiError`

### URL param strategy
- Keep current server wrapper strategy (`searchParams` -> `presetTopicId`)

### Error model
- Keep typed `ApiError` contract in web API helper layer
- Surface mutation failures in a consistent user-facing message path

---

## Implementation order (agreed checkpoints)

### Checkpoint A — Foundation (no behavior change)
- [x] Add dependencies (`@tanstack/react-query`, `react-hook-form`, `zod`, `@hookform/resolvers`)
- [x] Add QueryClient provider in `apps/web/src/app/providers.tsx`
- [x] Build + smoke check

### Checkpoint B — Topics query migration
- [x] Refactor `use-exam-topics.ts` to use `useQuery`
- [x] Keep current submit flow unchanged
- [x] Build + verify topic load/error states

### Checkpoint C — Form migration
- [x] Replace reducer-driven form state with RHF + Zod in `quiz-start-client.tsx`
- [x] Preserve `presetTopicId` behavior and mode/topic interactions
- [x] Build + verify form behavior parity

### Checkpoint D — Submit mutation migration + cleanup
- [x] Replace manual submit state with `useMutation`
- [x] Keep sessionStorage handoff + navigation unchanged
- [x] Remove obsolete reducer code only after parity is confirmed
- [x] Final build + regression pass

---

## Verification checklist (for each checkpoint)

- [x] `pnpm --dir apps/web build`
- [x] `/quiz/start?topicId=<id>` preselect still works
- [x] Topic mode requires topic selection
- [x] Limit normalization/validation still enforced
- [x] Unauthenticated start shows expected error state
- [x] Successful start still stores `quiz-attempt:<id>` and routes to `/quiz/attempt/<id>`

---

## Out of scope for this refactor

- Full auth/session architecture overhaul
- Replacing `sessionStorage` attempt handoff with backend attempt fetch endpoint
- Quiz answer/submit loop (Ticket 04+)
