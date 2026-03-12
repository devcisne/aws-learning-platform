# Ticket 03 — Quiz Session Bootstrap End-to-End

## Status

In Progress 🟡 (Batch A-E complete, Batch F verification/docs update in progress)

> 🔖 Pinned follow-up: `docs/todo-quiz-start-refactor.md`

## Objective
Deliver the first true **quiz vertical slice** so an authenticated user can:

1. choose a quiz scope from UI,
2. start a quiz session,
3. receive the first question set from live API.

This ticket establishes the quiz foundation that Ticket 4 (answer submission + scoring + explanations) will build on.

---

## Full implementation checklist

1. **Data model (backend)**
   - Add entities for quiz question bank and attempts (MVP subset)
   - Define relationships to existing `Topic` and `User`
   - Keep schema SQLite-friendly and Postgres-portable

2. **Migration + DB safety**
   - Generate migration via TypeORM CLI
   - Apply migration on local DB
   - Validate table creation + FKs + indexes

3. **Seed data (minimum representative set)**
   - Seed questions for at least 2–3 existing topics
   - Seed options per question following real AWS exam format constraints
   - Ensure each question has explanation + difficulty + tags

4. **Quiz bootstrap APIs**
   - `POST /quiz-attempts/start`
   - Return attempt metadata + initial question batch payload
   - Validate auth + request payload constraints

5. **Frontend pages/components**
   - Quiz start flow from study area (or dedicated quiz start entry)
   - Form controls for mode/topic selection (MVP subset)
   - Start action wired to live API (no mock data)

6. **UX states**
   - Loading state while starting quiz
   - Empty state when no questions match selection
   - Error state for validation/server failures

7. **Verification**
   - API bootstrap check with real seeded data
   - UI can start quiz and render initial question payload
   - Build passes (api + web)
   - No regressions in Ticket 1 auth and Ticket 2 study browse flow

---

## Incremental execution batches (review gate after each batch)

1. **Batch A:** add backend quiz entities + exports only
   - `Question`, `QuestionOption`, `QuizAttempt`
   - relationships + enum fields only
   - no migration command, no seed, no API logic yet

2. **Batch B:** generate/apply migration + inspect SQL diff
   - create migration from new entities
   - apply migration locally
   - verify schema/FKs/indexes/constraints

3. **Batch C:** add seed data only
   - representative question set across 2–3 topics
   - enforce exam format constraints:
     - single: 4 options, exactly 1 correct
     - multi: 5 options, at least 2 correct

4. **Batch D:** add quiz bootstrap API only
   - `POST /quiz-attempts/start`
   - auth + payload validation
   - returns attempt metadata + initial question batch

5. **Batch E:** add web quiz bootstrap flow only
   - start page + attempt shell page
   - BFF route wiring (`/api/quiz-attempts/start`)
   - loading/empty/error states for start flow

6. **Batch F:** verification + docs sync
   - API and UI checks
   - build checks (`apps/api`, `apps/web`)
   - update checklist status in this ticket doc

**Execution rule:** stop after each batch and wait for explicit review/approval before continuing.

---

## Scope for this ticket

### In scope
- Backend question bank entities + attempt bootstrap entities (minimum)
- Migration + seed + start-quiz endpoint
- Frontend bootstrap/start flow and initial question rendering shell

### Out of scope
- Answer submission/scoring/explanations loop (Ticket 4)
- Progress aggregates/dashboard (Ticket 5)
- Recommendation engine (Ticket 6)
- Full timed exam simulation UX (Ticket 7)

---

## Exam format constraints (must match real AWS style)

### 1) Multiple Choice (Single Answer)
- exactly **4 options** (`A-D`)
- exactly **1 correct option**
- instruction text: **"Select ONE answer"**

### 2) Multiple Response (Select Multiple)
- exactly **5 options** (`A-E`)
- at least **2 correct options**
- instruction text: **"Select TWO answers"** (or explicit count where applicable)

### Validation policy
- reject invalid option counts per type
- reject invalid correct-answer counts per type
- enforce option labels in sorted order (`A..D` or `A..E`)

---

## Proposed entity details (MVP subset)

### `Question`
- `id` (uuid)
- `topicId` (FK)
- `questionType` (`single | multi`)
- `instruction` (`select_one | select_two`)
- `prompt` (text)
- `explanation` (text)
- `difficulty` (`easy | medium | hard`)
- `tags` (simple-json/text[] pattern)
- `isActive` (boolean)
- `createdAt`, `updatedAt`

### `QuestionOption`
- `id` (uuid)
- `questionId` (FK)
- `label` (strict: `A`, `B`, `C`, `D`, optional `E` for multi)
- `content` (text)
- `isCorrect` (boolean)
- `sortOrder` (int)

### `QuizAttempt`
- `id` (uuid)
- `userId` (FK)
- `mode` (`topic | mixed | exam`)
- `topicId` (nullable FK for topic mode)
- `status` (`in_progress | completed`)
- `totalQuestions` (int)
- `startedAt` (datetime)
- `finishedAt` (nullable datetime)

> Note: `QuizAttemptAnswer` can be introduced in Ticket 4 if we want to keep Ticket 3 truly bootstrap-focused.

---

## API contract (draft)

### `POST /quiz-attempts/start`

Request (example):
```json
{
  "mode": "topic",
  "topicId": "866b88ab-769f-4bf3-a651-493eccdfed55",
  "limit": 10
}
```

Response (example):
```json
{
  "attempt": {
    "id": "...",
    "mode": "topic",
    "topicId": "...",
    "status": "in_progress",
    "totalQuestions": 10,
    "startedAt": "2026-03-11T01:00:00.000Z"
  },
  "questions": [
    {
      "id": "...",
      "topicId": "...",
      "questionType": "single",
      "instruction": "select_one",
      "prompt": "Which statement about Lambda concurrency is true?",
      "difficulty": "medium",
      "tags": ["lambda", "scaling"],
      "options": [
        { "id": "...", "label": "A", "content": "...", "sortOrder": 1 },
        { "id": "...", "label": "B", "content": "...", "sortOrder": 2 },
        { "id": "...", "label": "C", "content": "...", "sortOrder": 3 },
        { "id": "...", "label": "D", "content": "...", "sortOrder": 4 }
      ]
    }
  ]
}
```

---

## Frontend implementation notes

- Keep routing simple and explicit (App Router):
  - `/quiz/start` (mode/topic selection)
  - `/quiz/attempt/[attemptId]` (initial question rendering shell)
- Use web BFF/proxy route for quiz bootstrap:
  - `/api/quiz-attempts/start`
- Prefer server actions or route-handler mediated POST flow for cleaner auth/cookie evolution.
- Reuse shared UI components where possible; avoid design detours.

---

## Validation and error handling expectations

- 401 when user is unauthenticated
- 400 for invalid mode/topic/limit values
- 404 when provided `topicId` is not found
- 422 when requested scope has no active questions
- 422 when seeded/persisted question violates exam format constraints
- Stable JSON error format from Nest exception layer

---

## Verification checklist (Definition of Done)

### Data
- [x] Migration generated and committed
- [x] Migration applied successfully
- [x] Seed questions/options inserted and queryable
- [x] Single-answer questions verified as 4 options + 1 correct
- [x] Multi-response questions verified as 5 options + >=2 correct

### API
- [x] `POST /quiz-attempts/start` creates attempt and returns initial question batch
- [x] Auth and validation errors return expected status codes

### UI
- [x] User can start quiz from UI with live API
- [x] Loading state implemented for start action
- [x] Empty state implemented for no-question scenario
- [x] Error state implemented for bootstrap failures

### Stability
- [x] `pnpm --dir apps/api build` passes
- [x] `pnpm --dir apps/web build` passes
- [x] Ticket 1 + Ticket 2 flows still work

---

## Risks and mitigations

- **Risk:** Overbuilding answer logic in bootstrap ticket.
  - **Mitigation:** Keep Ticket 3 to session start + first payload only.
- **Risk:** Multi-select scoring policy leaks into Ticket 3.
  - **Mitigation:** Lock question format now; scoring policy fully deferred to Ticket 4.
- **Risk:** Sparse question seed causes poor testability.
  - **Mitigation:** Seed at least 2–3 topics with varied difficulty and both question types.

---

## Handoff to Ticket 4

Ticket 4 will add answer submission, correctness evaluation, and explanation/summary UX over the `QuizAttempt` started in Ticket 3.
