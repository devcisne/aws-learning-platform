# Design

## Context

See proposal.md (Why) and the delta specs for required behavior. Current state that shapes the approach:

- `StartQuizAttemptService` selects with one `ORDER BY RANDOM() LIMIT n` query and has no notion of domains; `exam` and `mixed` behave identically.
- `GetQuizAttemptService` returns `correctOptionIds` and `explanation` for every answered question regardless of status. In exam mode that would reveal answers on reload.
- `FinishQuizAttemptService` builds the review only from answered questions and has no domain data. The result is only available from the finish response, so reloading a finished attempt shows a dead question view (an existing gap in all modes).
- Answers are insert-only, with a unique `(attemptId, questionId)` index.
- `ProgressService` and `RecommendationsService` aggregate `status = 'completed'` attempts only.
- The API has almost no automated tests (`app.controller.spec.ts` only) and no DB test harness. The web app has vitest + Testing Library configured but no tests in the quiz flow.
- `useQuizAttemptSession` bootstraps with `useEffect` + `useState` rather than `useQuery`. That is a pre-existing deviation from the conventions; this change extends the hook as is and does not migrate it.

## Goals / Non-Goals

**Goals:**
- The server is the only authority on time: the client never decides whether an answer is late.
- One code path computes the result summary, used by both finish and read.
- Selection and scoring math lives in pure functions that can be unit-tested without a database.

**Non-Goals:**
- No scheduler or background worker; expiry is handled lazily.
- No refactor of `useQuizAttemptSession` to React Query beyond what this change needs.
- No change to topic/mixed selection randomness or scoring.

## Decisions

### 1. Data model: three nullable columns on `quiz_attempts`
Add `timeLimitSeconds integer NULL`, `expiresAt datetime NULL`, and `finishReason simple-enum('manual','expired') NULL`. Non-exam attempts keep `NULL` timing. The migration also sets `finishReason = 'manual'` for existing completed rows so every completed attempt has a reason.
- *Alternative*: a separate `quiz_attempt_config` table. Rejected: one-to-one data with no independent lifecycle, and it adds a join to every read.
- *Alternative*: derive `expiresAt` from `startedAt + timeLimitSeconds` at read time. Rejected: storing it keeps deadline queries (`expiresAt < now`) indexable and simple.

### 2. Domain-weighted selection
A pure `allocateDomainQuotas(domains: {id, weightPercent, sortOrder}[], count)` returns per-domain counts using largest-remainder rounding: floor each `count × w / Σw`, then hand out the leftover slots by descending fractional part, ties by `sortOrder`. Domains with `null` weight get 0. Then for each domain with a quota > 0 it runs `question JOIN topic WHERE topic.domainId = :d AND isActive ORDER BY RANDOM() LIMIT quota`. Shortfall is filled with `isActive AND id NOT IN (:picked) ORDER BY RANDOM() LIMIT remaining`. The final list is shuffled so domains interleave.
- *Alternative*: one query sorted randomly, then trimmed per domain in memory. Rejected: it loads the whole bank, and the per-domain queries are at most 4–5 small ones.
- `RANDOM()` works in both SQLite and Postgres, so it stays portable.

### 3. Timer constants and clock
`SECONDS_PER_EXAM_QUESTION = 120` and `EXAM_DEADLINE_GRACE_SECONDS = 5` live in `apps/api/src/quiz/quiz.constants.ts`. Services read time with `new Date()`; tests control it with `vi.setSystemTime` instead of a clock abstraction (simpler, and the existing services already use `new Date()`). The grace window absorbs network latency for an answer clicked in the last second.

### 4. Lazy finalization through a shared `QuizAttemptExpiryService`
- `finalizeIfExpired(attempt)`: if `mode = 'exam'`, `status = 'in_progress'`, and `now > expiresAt + grace`, it runs a conditional `UPDATE quiz_attempts SET status='completed', finishReason='expired', finishedAt=expiresAt WHERE id=:id AND status='in_progress'` and returns the refreshed attempt. The `WHERE status` guard makes concurrent finalizers (page reload plus the client's auto-finish) safe: only one transition happens.
- `finalizeExpiredForUser(userId)`: the same update applied to all of the user's expired exam attempts in one statement.
- Get/answer/finish call `finalizeIfExpired` first; `ProgressService` and `RecommendationsService` call `finalizeExpiredForUser` before aggregating. `QuizModule` exports the service; `ProgressModule` and `RecommendationsModule` import `QuizModule` (no cycle: `QuizModule` depends only on `AuthModule`).
- `finishedAt = expiresAt` (not "now") so time-used stats aren't inflated by how late the user came back.
- The grace window only governs accepting late answers. An explicit finish at or after `expiresAt` (including the client's auto-finish when the countdown hits zero, which lands inside the grace window) is recorded as `expired` with `finishedAt = expiresAt`. Found during browser verification: without this, auto-finished exams were labelled `manual`.
- *Alternative*: a cron sweep. Rejected for now (non-goal); the lazy approach covers every path where the data is observed.

### 5. One result builder for finish and read
Extract `QuizAttemptResultBuilder.build(attempt)`. It loads all `quiz_attempt_questions` in order (so unanswered questions appear), answers with their selected options, correct options, and `question → topic → domain` for the breakdown. Breakdown rows: per domain present in the attempt, `{domainId, domainTitle, totalQuestions, correctCount, accuracyPercent}`, ordered by domain `sortOrder`. Finish transitions the status, then calls the builder. Read calls it when `status = 'completed'` and returns it as `result`, and returns `null` otherwise.

### 6. Feedback withholding as a discriminated union in `packages/types`
```ts
type QuizAnswerState =
  | { questionId: string; selectedOptionIds: string[]; feedbackWithheld: true }
  | { questionId: string; selectedOptionIds: string[]; feedbackWithheld: false;
      isCorrect: boolean; scoreAwarded: number; correctOptionIds: string[]; explanation: string };
```
`SubmitQuizAttemptAnswerResponseDto = { attemptId; progress } & QuizAnswerState`, and `GetQuizAttemptResponseDto.answers: QuizAnswerState[]`. The withheld branch is used when `mode = 'exam' && status = 'in_progress'`. Correctness is still computed and stored at submit time, so finish and progress need no special handling.
- *Alternative*: make the correctness fields nullable. Rejected: TypeScript can't then force callers to check, and leaking would be a silent bug.

Other contract additions: the start and read `attempt` blocks gain `timeLimitSeconds`, `expiresAt`, and `finishReason` (read only); both responses gain top-level `serverTime`; `FinishQuizAttemptResponseDto` gains `attempt.finishReason`, `summary.domainBreakdown`, and review entries for unanswered questions; `GetQuizAttemptResponseDto` gains `result: FinishQuizAttemptResponseDto | null`.

### 7. Changing exam answers
For exam attempts, an existing answer row is updated in a transaction (`manager.transaction`): delete the old `quiz_attempt_answer_options`, update `isCorrect`/`scoreAwarded`/`answeredAt`, and insert the new options. The unique index stays, so there are still no duplicate rows. Topic/mixed keep the 409.

### 8. Web
- **`use-exam-countdown.ts`** (new hook): on receiving an attempt it stores `offsetMs = Date.parse(serverTime) - Date.now()`, ticks once a second, exposes `remainingSeconds`, and fires `onExpire` exactly once. **`exam-countdown.tsx`** (new presentational component) shows `h:mm:ss` and switches to a warning style under 5 minutes.
- **`useQuizAttemptSession`**: seeds selections from `payload.answers`. In exam mode feedback is never shown; "Save answer" stays enabled whenever the selection differs from the saved one. `onExpire` → finish. If finish returns 409 (already finalized by a concurrent read), it refetches the attempt and uses `result`. On bootstrap, `status = 'completed'` with a `result` goes straight to the summary.
- **`QuizSummary`**: adds a domain breakdown table, an "ended: time ran out" badge for `finishReason = 'expired'`, time used (`finishedAt - startedAt`), and "not answered" rows in the review.
- **Start form**: switching to `exam` sets `limit` to 65; switching away sets it back to 10 if it is still 65.
- The BFF routes pass bodies through unchanged, so they need no edits.

### 9. Test harness
Add `apps/api/src/test-utils/create-test-data-source.ts` (in-memory SQLite, all entities, `synchronize: true`) and a small fixture builder (exam → domains → topics → questions/options, user). Service tests instantiate services with real repositories from that DataSource. Using `synchronize` in tests is deliberate: migrations are verified separately by running `db:run` against a scratch DB file.

## Risks / Trade-offs

- [Client clock skew makes the countdown wrong] → offset computed from `serverTime`; the server enforces the deadline anyway, so skew only affects the display.
- [Auto-finish and lazy finalization race] → conditional `UPDATE … WHERE status = 'in_progress'`; the losing finish gets 409, and the client handles it by refetching.
- [Bank of 5 questions makes the exam a 10-minute toy] → accepted and called out in the proposal; the bank expansion change fixes it with no code change here.
- [Abandoned exams lower progress accuracy once finalized] → intended (it matches the real exam). Visible as `expired` in recent attempts.
- [Lazy finalization means an abandoned attempt stays `in_progress` in the DB until observed] → every read path finalizes first, so no user-visible state is stale.
- [Discriminated-union DTO changes break web compile where correctness fields are read] → intended: the compiler points at every place that must handle withheld feedback.
- [Upsert of exam answers without a transaction could leave partial selections] → wrapped in a transaction.

## Migration Plan

1. Generate the migration from the entity change (`pnpm --dir apps/api db:generate`), check that it only adds the three nullable columns, then add the `UPDATE … SET finishReason='manual' WHERE status='completed'` backfill.
2. Apply with `db:run`. Verify old attempts still read and finish correctly.
3. **Rollback:** `pnpm --dir apps/api db:revert` drops the columns (SQLite table rebuild handled by TypeORM). Then revert the code commit. Exam attempts created in the meantime keep working as untimed attempts after rollback, because the old code ignores the missing columns.
