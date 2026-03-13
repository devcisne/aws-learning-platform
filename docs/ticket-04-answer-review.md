# Ticket 04 — Answer Submission + Review UX

## Status

Completed ✅

## Objective

Deliver the second quiz vertical slice so an authenticated user can:

1. submit answers for quiz questions,
2. receive correctness + explanation feedback,
3. finish an attempt and see score/review summary.

This ticket builds directly on Ticket 3 quiz bootstrap (`POST /quiz-attempts/start`).

---

## Full implementation checklist

1. **Data model (backend, normalized)**
   - Add `QuizAttemptAnswer` entity (one answer row per attempt question)
   - Add `QuizAttemptAnswerOption` entity (one row per selected option)
   - Wire relationships to existing `QuizAttempt`, `Question`, and `QuestionOption`
   - Add uniqueness constraints to prevent duplicate answer records

2. **Migration + DB safety**
   - Generate migration via TypeORM CLI
   - Apply migration on local DB
   - Validate FKs + unique constraints + indexes

3. **Shared contracts (`packages/types`)**
   - Add answer submit request/response DTOs
   - Add finish attempt response DTO (score + review payload)
   - Keep compatibility with Ticket 3 start-attempt contracts

4. **Quiz answer API (backend)**
   - Add `POST /quiz-attempts/:id/answer`
   - Validate attempt ownership + status (`in_progress`)
   - Validate selections for question type (`single` vs `multi`)
   - Persist answer + selected options rows
   - Return immediate correctness + explanation payload

5. **Quiz finish API (backend)**
   - Add `POST /quiz-attempts/:id/finish`
   - Compute final score summary from persisted answers
   - Mark attempt as `completed` + set `finishedAt`
   - Return per-question review payload (selected vs correct + explanation)

6. **Web BFF route handlers (web app)**
   - Add `/api/quiz-attempts/[id]/answer`
   - Add `/api/quiz-attempts/[id]/finish`
   - Keep cookie/token refresh pattern aligned with existing start route

7. **Frontend attempt UX**
   - Extend `/quiz/attempt/[attemptId]` page with answer interaction flow
   - Support single-choice and multi-choice selection UX
   - Submit answer action with loading/error states
   - Show immediate feedback panel (correctness + explanation)
   - Add finish action and summary/review rendering

8. **Verification**
   - API answer/finish checks against seeded questions
   - End-to-end UI flow from start -> answers -> finish summary
   - Build passes (`apps/api`, `apps/web`)
   - No regressions in Ticket 1–3 flows

---

## Incremental execution batches (review gate after each batch)

1. **Batch A:** contracts + normalized entity scaffolding only
   - Add DTO skeletons in `packages/types`
   - Add `QuizAttemptAnswerEntity`, `QuizAttemptAnswerOptionEntity`
   - Add exports/relations only (no migration, no service/controller logic)

2. **Batch B:** migration + schema verification
   - Generate/apply migration
   - Verify FKs/unique constraints/indexes
   - Confirm schema integrity in local DB

3. **Batch C:** backend answer submission endpoint
   - Implement `POST /quiz-attempts/:id/answer`
   - Ownership + status + payload validations
   - Scoring evaluation + persistence + response payload

4. **Batch D:** backend finish endpoint
   - Implement `POST /quiz-attempts/:id/finish`
   - Aggregate score/review data
   - Mark attempt completed and return summary payload

5. **Batch E:** web BFF route handlers
   - Implement proxy routes for answer/finish
   - Align auth refresh + error mapping patterns

6. **Batch F:** web attempt interactions + review UI
   - Answer select/submit/feedback/next flow
   - Finish and summary rendering
   - Loading/empty/error UX polish for attempt loop

7. **Batch G:** verification + docs sync
   - Build checks + manual E2E checks
   - Update this ticket status/checklist
   - Update `docs/implementation-plan.local.md` status snapshot

**Execution rule:** stop after each batch and wait for explicit review/approval before continuing.

---

## Scope for this ticket

### In scope
- Normalized answer persistence model (`quiz_attempt_answers` + `quiz_attempt_answer_options`)
- Answer submit/finish backend endpoints + web BFF proxies
- Attempt question answering flow and summary/review UI

### Out of scope
- Dashboard/progress aggregation (Ticket 5)
- Recommendation engine (Ticket 6)
- Full timed exam simulation UX and timer policies (Ticket 7)

---

## Proposed normalized entity details

### `QuizAttemptAnswer`
- `id` (uuid)
- `attemptId` (FK -> `quiz_attempts.id`)
- `questionId` (FK -> `questions.id`)
- `isCorrect` (boolean)
- `scoreAwarded` (integer)
- `answeredAt` (datetime)
- `createdAt`, `updatedAt`

Constraints:
- unique (`attemptId`, `questionId`)

### `QuizAttemptAnswerOption`
- `id` (uuid)
- `attemptAnswerId` (FK -> `quiz_attempt_answers.id`)
- `optionId` (FK -> `question_options.id`)
- `createdAt`

Constraints:
- unique (`attemptAnswerId`, `optionId`)

---

## API contracts (draft)

### `POST /quiz-attempts/:id/answer`

Request (example):
```json
{
  "questionId": "c2f2f5f8-2f7d-4c8f-a727-3ad9ff3d9f9e",
  "selectedOptionIds": ["2f6c56a2-5ff5-4df3-8ab7-5d6889d8fcf8"]
}
```

Response (example):
```json
{
  "attemptId": "4e7fbf34-6d2c-4d8b-8a9d-80f7caa9b9a9",
  "questionId": "c2f2f5f8-2f7d-4c8f-a727-3ad9ff3d9f9e",
  "isCorrect": true,
  "scoreAwarded": 1,
  "selectedOptionIds": ["2f6c56a2-5ff5-4df3-8ab7-5d6889d8fcf8"],
  "correctOptionIds": ["2f6c56a2-5ff5-4df3-8ab7-5d6889d8fcf8"],
  "explanation": "Lambda reserved concurrency sets a hard cap...",
  "progress": {
    "answeredCount": 3,
    "totalQuestions": 10
  }
}
```

### `POST /quiz-attempts/:id/finish`

Response (example):
```json
{
  "attempt": {
    "id": "4e7fbf34-6d2c-4d8b-8a9d-80f7caa9b9a9",
    "status": "completed",
    "startedAt": "2026-03-13T00:00:00.000Z",
    "finishedAt": "2026-03-13T00:12:33.000Z",
    "totalQuestions": 10
  },
  "summary": {
    "correctCount": 7,
    "answeredCount": 10,
    "scorePercent": 70
  },
  "review": [
    {
      "questionId": "c2f2f5f8-2f7d-4c8f-a727-3ad9ff3d9f9e",
      "isCorrect": true,
      "selectedOptionIds": ["2f6c56a2-5ff5-4df3-8ab7-5d6889d8fcf8"],
      "correctOptionIds": ["2f6c56a2-5ff5-4df3-8ab7-5d6889d8fcf8"],
      "explanation": "Lambda reserved concurrency sets a hard cap..."
    }
  ]
}
```

---

## Scoring policy for Ticket 4 (lock before implementation)

Status: ✅ **Locked/approved** — all-or-nothing policy confirmed.

### Default policy (recommended)
- **All-or-nothing**
  - Single-answer: selected option must equal correct option
  - Multi-answer: selected option set must exactly equal correct option set

### Why lock now
- Prevents ambiguity in backend logic and frontend messaging
- Keeps summary math deterministic
- Leaves room for partial-credit policy in later ticket if desired

---

## Validation and error handling expectations

- `401` unauthenticated
- `403` attempt does not belong to user
- `404` attempt/question/option not found in expected context
- `400` invalid payload (e.g., empty selections)
- `422` invalid selection cardinality for question type
- `409` attempt already completed or duplicate answer conflict
- stable JSON error contract from Nest layer for web mapping

---

## Verification checklist (Definition of Done)

### Data
- [x] Migration generated and committed
- [x] Migration applied successfully
- [x] Unique constraints prevent duplicate per-question answer rows
- [x] Option FK integrity enforced via answer-option join table

### API
- [x] `POST /quiz-attempts/:id/answer` persists answer and returns feedback payload
- [x] `POST /quiz-attempts/:id/finish` returns score + review payload
- [x] Ownership/status/validation errors return expected status codes

### UI
- [x] User can answer single and multi questions in attempt flow
- [x] Immediate feedback + explanation shown per submission
- [x] User can finish attempt and see summary + per-question review
- [x] Loading and error states implemented for answer/finish actions

### Stability
- [x] `pnpm --dir apps/api build` passes
- [x] `pnpm --dir apps/web build` passes
- [x] Ticket 1–3 flows still work

---

## Implementation notes (completed)

- Added normalized entities:
  - `quiz_attempt_answers`
  - `quiz_attempt_answer_options`
- Added migration: `apps/api/src/migrations/1773364252431-Migration.ts`
- Added backend endpoints:
  - `POST /quiz-attempts/:attemptId/answer`
  - `POST /quiz-attempts/:attemptId/finish`
- Added web BFF routes:
  - `apps/web/src/app/api/quiz-attempts/[id]/answer/route.ts`
  - `apps/web/src/app/api/quiz-attempts/[id]/finish/route.ts`
- Extended frontend attempt page:
  - answer selection/submit flow
  - immediate correctness + explanation feedback
  - finish flow with summary/review rendering

Verification run:
- `pnpm --filter @aws-learning-platform/types build`
- `pnpm --dir apps/api build`
- `pnpm --dir apps/web build`

---

## Risks and mitigations

- **Risk:** Scoring policy churn during implementation
  - **Mitigation:** lock all-or-nothing policy for Ticket 4, document clearly

- **Risk:** Question-option mismatch or invalid option IDs in requests
  - **Mitigation:** strict ownership/context validation (option must belong to question in attempt)

- **Risk:** Duplicate submissions for same question
  - **Mitigation:** unique (`attemptId`, `questionId`) + explicit 409 conflict behavior

- **Risk:** Frontend state drift between optimistic UI and backend truth
  - **Mitigation:** use server response as source of truth after each submit

---

## Rollback notes

- Keep migration changes isolated to Ticket 4 entities and relation wiring.
- If rollback is needed:
  1. revert Ticket 4 code,
  2. revert latest migration,
  3. confirm Ticket 3 start-attempt flow still operates unchanged.

---

## Handoff to Ticket 5

Ticket 5 can build on `quiz_attempt_answers` data for aggregated progress:
- per-domain/per-topic accuracy,
- recent attempt trends,
- weak-topic recommendations input.
