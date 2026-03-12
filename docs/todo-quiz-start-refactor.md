# TODO (Pinned) — `apps/web/src/app/quiz/start/page.tsx` Refactor

## Why this exists

Current implementation is functionally correct for Ticket 03, but quality/maintainability is below the standard we want for long-term evolution.

This TODO is intentionally pinned so we can address a different priority first without losing the refactor plan.

---

## Refactor goals

1. Replace ad-hoc URL param parsing (`window.location.search`) with Next-native approach.
2. Reduce state fragmentation (too many disconnected `useState` hooks).
3. Separate concerns: URL/input state, domain/topic fetching, submit orchestration, and view rendering.
4. Improve type and error handling contracts.
5. Keep behavior unchanged (no product/UX regression) while improving code quality.

---

## Key issues identified

### 1) URL parameter parsing via `window.location.search`
- Non-idiomatic for Next App Router.
- Not reactive to navigation changes.
- Weak testability and late initialization side-effects.

### 2) State model is too fragmented
- Many independent `useState` hooks:
  - form: `token`, `mode`, `topicId`, `limit`
  - domains fetch: `isLoadingDomains`, `domainsError`, `domains`
  - submit: `isStarting`, `startError`
- Increases accidental state coupling and makes transitions hard to reason about.

### 3) Data-fetching logic in component body
- Manually managed loading/error lifecycle in `useEffect`.
- No explicit cancellation/abort handling.
- Harder to test and reuse.

### 4) Validation and coercion are simplistic
- `Number(value) || 1` style coercion hides invalid inputs.
- Validation is spread across disabled conditions + runtime API errors.

### 5) Error handling is not strongly typed
- `startQuizAttempt` throws generic `Error` with raw text.
- UI cannot reliably discriminate expected API failures.

### 6) Navigation payload depends on `sessionStorage`
- Works for bootstrap, but brittle on refresh/new-tab.
- Should be isolated now and replaced with API-backed attempt load later.

---

## Proposed target architecture

### File split
- `apps/web/src/app/quiz/start/page.tsx` → server wrapper
- `apps/web/src/app/quiz/start/quiz-start-client.tsx` → client component
- `apps/web/src/app/quiz/start/use-quiz-start-form.ts` → reducer or form hook
- `apps/web/src/app/quiz/start/use-exam-topics.ts` (optional) → topics fetch hook

### State model
Use reducer or grouped state with explicit subtrees:
- `form`: token, mode, topicId, limit
- `topics`: data + status + error
- `submit`: status + error

### URL param strategy
- Read `searchParams` in server wrapper and pass `presetTopicId` prop to client component.
- Avoid direct `window` parsing.

### Error model
- Introduce typed `ApiError` in web API helper layer.
- Parse API error payload consistently.

---

## Implementation order (suggested)

- [ ] Step 1: Introduce server wrapper + pass `presetTopicId`
- [ ] Step 2: Move existing UI to dedicated client component
- [ ] Step 3: Consolidate state via reducer/custom hook
- [ ] Step 4: Centralize validation and input normalization
- [ ] Step 5: Improve typed API error parsing in `startQuizAttempt`
- [ ] Step 6: Add abort handling for topic fetch
- [ ] Step 7: Re-run `pnpm --dir apps/web build` and verify no behavior regressions

---

## Out of scope for this refactor

- Full auth/session architecture overhaul
- Replacing `sessionStorage` attempt handoff with backend attempt fetch endpoint
- Quiz answer/submit loop (Ticket 04+)
