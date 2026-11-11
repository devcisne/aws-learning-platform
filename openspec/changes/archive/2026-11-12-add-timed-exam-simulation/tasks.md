# Tasks

## 1. Contracts and data model

- [x] 1.1 In `packages/types/src/dtos/quiz.dto.ts` add `QuizFinishReason`, the `QuizAnswerState` union, timing fields (`timeLimitSeconds`, `expiresAt`, `finishReason`), `serverTime`, `summary.domainBreakdown`, and `GetQuizAttemptResponseDto.result` per design §6; verify `pnpm --dir packages/types build` passes
- [x] 1.2 Add `timeLimitSeconds`, `expiresAt`, and `finishReason` (nullable) to `QuizAttemptEntity`; verify the entity compiles with `pnpm --dir apps/api exec tsc --noEmit -p tsconfig.json` limited to entity errors (service errors from 1.1 are expected until groups 3–6)
- [x] 1.3 Generate the migration (`pnpm --dir apps/api db:generate`), confirm it only adds the three nullable columns, and append the `finishReason = 'manual'` backfill for completed rows; verify `db:run` then `db:revert` then `db:run` succeed against a copy of the local DB and old attempts keep their data

## 2. API test harness

- [x] 2.1 Add `apps/api/src/test-utils/create-test-data-source.ts` (in-memory SQLite, all entities, `synchronize: true`) and a fixture builder for user, exam → domains (with weights/sortOrder) → topics → questions/options; verify with a smoke spec that builds fixtures and reads them back (`pnpm --dir apps/api test -- --run test-utils`)

## 3. Domain-weighted exam selection

- [x] 3.1 Write failing unit tests for `allocateDomainQuotas`: 32/26/24/18 weights at 10 → 3/3/2/2, null-weight domains get 0, ties broken by `sortOrder`, quotas always sum to the count; then implement it and verify the tests pass
- [x] 3.2 Write failing `StartQuizAttemptService` tests: default limit 10 for topic/mixed and 65 for exam, exam picks per-domain shares, a short domain is topped up from others, a bank smaller than the limit yields all questions, exam sets `timeLimitSeconds = 120 × totalQuestions` and `expiresAt`, non-exam timing is `null`, response includes `serverTime`; then implement (design §2, §3) and verify the tests pass

## 4. Expiry and lazy finalization

- [x] 4.1 Add `quiz.constants.ts` (`SECONDS_PER_EXAM_QUESTION`, `EXAM_DEADLINE_GRACE_SECONDS`) and write failing `QuizAttemptExpiryService` tests using `vi.setSystemTime`: untouched within grace, finalized after grace with `finishReason` `expired` and `finishedAt = expiresAt`, non-exam never finalized, second concurrent call is a no-op, `finalizeExpiredForUser` only touches that user's expired exams; then implement (design §4), export it from `QuizModule`, and verify the tests pass

## 5. Result builder and finish

- [x] 5.1 Write failing `QuizAttemptResultBuilder` tests: review includes unanswered questions with empty selection and `isCorrect` false, `scorePercent` counts unanswered as incorrect, domain breakdown ordered by `sortOrder` with correct counts and `accuracyPercent`; then implement (design §5) and verify the tests pass
- [x] 5.2 Write failing `FinishQuizAttemptService` tests: manual finish sets `finishReason` `manual`, finishing an exam past its deadline returns 200 with `expired`, finishing twice returns 409; refactor finish to finalize-if-expired then use the builder, and verify the tests pass

## 6. Read and answer

- [x] 6.1 Write failing `GetQuizAttemptService` tests: in-progress exam answers are `feedbackWithheld: true` with selections only, completed exam reveals feedback and includes `result`, in-progress `result` is `null`, reading an expired exam finalizes it, another user's attempt is 404; then implement and verify the tests pass
- [x] 6.2 Write failing `SubmitQuizAttemptAnswerService` tests: exam answer response is withheld, re-answering an exam question replaces the selection and re-scores without raising `answeredCount`, an answer 3 s past `expiresAt` is accepted, one 6 s past is 409 and finalizes the attempt, topic/mixed duplicate is still 409; then implement (design §7, transaction-wrapped) and verify the tests pass
- [x] 6.3 Verify `pnpm --dir apps/api build` and `pnpm --dir apps/api test -- --run` pass with the quiz module fully wired

## 7. Progress and recommendations

- [x] 7.1 Write failing tests that an abandoned exam past its deadline is counted as completed by `ProgressService.getMeProgress` and contributes to `RecommendationsService.getMeRecommendations`; call `finalizeExpiredForUser` in both, import `QuizModule` in their modules, and verify the tests pass and `pnpm --dir apps/api build` passes

## 8. Web

- [x] 8.1 Write failing tests for `use-exam-countdown` with fake timers (server-offset correction, 1 s ticks, `onExpire` fires exactly once, already-expired fires immediately); implement it plus the `exam-countdown.tsx` component (warning style under 5 min) and verify `pnpm --dir apps/web test -- --run` passes
- [x] 8.2 Update `useQuizAttemptSession`: seed selections from `payload.answers`, never show feedback in exam mode, allow re-saving a changed selection, finish on expiry, refetch and use `result` on a 409 from finish, open straight to the summary when the attempt is completed; cover these with `renderHook` tests mocking `@/lib/quiz-api` and verify they pass
- [x] 8.3 Update `quiz-question-card.tsx` / `quiz-feedback-panel.tsx` to narrow on `feedbackWithheld`, and `quiz-attempt-client.tsx` to show the countdown, answered count, and "Save answer" label in exam mode (presentational only, test-first skipped); verify `pnpm --dir apps/web build` passes
- [x] 8.4 Write failing Testing Library tests for `QuizSummary`: domain breakdown table, "time ran out" badge for `expired`, time used, unanswered rows in review; implement and verify the tests pass
- [x] 8.5 Write a failing test that choosing `exam` in the start form sets the limit to 65 and switching back restores 10; implement in `use-quiz-start-form.ts` / `quiz-start-client.tsx` and verify the test passes
- [x] 8.6 Verify `pnpm --dir apps/web build` and `pnpm --dir apps/web lint` pass

## 9. End-to-end verification

- [x] 9.1 With `pnpm dev`: start an exam with limit 1 (2-minute timer), answer, change the answer, reload mid-exam (countdown continues from the server deadline, selection kept), let it expire, and confirm the summary shows "time ran out" with the domain breakdown; then reload the attempt (summary again) and open `/progress` (attempt listed)
- [x] 9.2 Start a topic quiz and confirm instant feedback, the duplicate-answer block, and the finish summary are unchanged apart from the new breakdown; verify `openspec validate add-timed-exam-simulation --strict` passes

## Workflow follow-up

- Archive the change with `/opsx:archive` once implementation is verified.
