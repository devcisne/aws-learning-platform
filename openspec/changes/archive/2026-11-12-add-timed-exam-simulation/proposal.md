# Proposal

## Why

The `exam` quiz mode exists in name only: it behaves like an untimed mixed quiz with instant feedback, so it gives no realistic rehearsal for DVA-C02 (65 questions, 130 minutes, no feedback until the end, results by domain). A timed simulation is the next roadmap item and the core "am I ready?" feature of the product.

## What Changes

- Exam-mode attempts default to 65 questions (still capped at what the bank holds) and are drawn in proportion to each domain's `weightPercent`, topping up randomly when a domain runs short.
- Exam-mode attempts get a server-side time limit (2 minutes per question, matching the real 130 min / 65 questions) and a stored deadline. Answers after the deadline are rejected, and an expired attempt is finalized automatically the next time it is touched.
- During an exam-mode attempt, correctness, correct options, and explanations are withheld (on answer submission and on re-reading the attempt), and answers may be changed until the attempt ends.
- The finish summary gains a per-domain breakdown, the reason the attempt ended (`manual` | `expired`), and a review that lists every question in the attempt, including unanswered ones. This applies to all modes.
- Reading a completed attempt returns its result summary, so reloading the page after finishing (or after time runs out) shows the results instead of a dead question view.
- Web: the quiz start form defaults the question count to 65 when `exam` is chosen; the attempt page shows a countdown synced to server time, hides feedback in exam mode, lets you change answers, auto-finishes at zero, and renders the domain breakdown in the summary.

Out of scope:
- Growing the question bank (only 5 seeded questions today). That is a separate change; until then an exam attempt is as long as the bank allows.
- Flag-for-review, pause/resume of the timer, and the real exam's scaled 100–1000 score / pass mark.
- Background jobs or schedulers. Expired attempts are finalized lazily.
- Partial credit for multi-select (scoring stays all-or-nothing).

## Capabilities

### New Capabilities
- `exam-simulation`: Timed, exam-realistic attempts: domain-weighted question selection, server-enforced time limit and auto-finalization, withheld feedback, and changeable answers until the attempt ends.

### Modified Capabilities
- `quiz-attempts`: Start applies a mode-dependent default question count and returns timing fields; reading an attempt returns timing fields and, once completed, the result summary; the duplicate-answer rule applies to topic and mixed modes only; finishing returns a domain breakdown, end reason, and a review of every question.

## Impact

- **DB / migrations**: `quiz_attempts` gains `timeLimitSeconds`, `expiresAt`, and `finishReason` (nullable; existing rows unaffected). One generated TypeORM migration.
- **API**: behavior changes in `POST /quiz-attempts/start`, `GET /quiz-attempts/:id`, `POST /quiz-attempts/:id/answer`, `POST /quiz-attempts/:id/finish`. `GET /me/progress` and `GET /me/recommendations` finalize the caller's expired exam attempts before aggregating. No new routes.
- **Contracts (`packages/types`)**: the start, read, answer, and finish response DTOs gain fields; the answer response becomes a union discriminated by `feedbackWithheld`. Additive for existing consumers except code that reads correctness fields, which must narrow on `feedbackWithheld`.
- **Web BFF**: no route changes (pass-through).
- **Web UI**: `/quiz/start` form defaults; `/quiz/attempt/[attemptId]` session hook, a new countdown component, question card / feedback panel for exam mode, summary domain breakdown, and rendering a completed attempt on reload.
