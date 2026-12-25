# quiz-attempts Specification

## Purpose
Question bank and the quiz attempt lifecycle: start an attempt, answer questions one by one with immediate feedback and explanations, then finish with a scored review. Every operation requires a session and acts only on the user's own attempts.

## Requirements

### Requirement: Question bank format
Each question SHALL belong to one topic and have a `questionType` (`single` | `multi`), prompt, explanation, difficulty (`easy` | `medium` | `hard`), tags, and options. Questions SHALL follow the real exam format: `single` has 4 options with exactly 1 correct; `multi` has 5 options with at least 2 correct.

#### Scenario: Correct answers are not leaked
- **WHEN** an in-progress attempt is sent to the browser
- **THEN** unanswered questions include option ids and texts but neither which options are correct nor the explanation

### Requirement: Start quiz attempt
The system SHALL let a signed-in user start an attempt with `mode` (`topic` | `mixed` | `exam`), a topic for `topic` mode, and an optional `limit` (1-65; default 10 for `topic` and `mixed`, 65 for `exam`). It SHALL select up to `limit` questions in scope (at random for `topic` and `mixed`, domain-weighted for `exam`), and store the attempt as `in_progress` with the questions in a fixed order.

#### Scenario: Topic quiz
- **WHEN** a user starts with `mode: topic` and an existing topic
- **THEN** only questions from that topic are selected

#### Scenario: Mixed or exam quiz
- **WHEN** a user starts with `mode: mixed` or `mode: exam`
- **THEN** questions are selected across all topics: at random for `mixed`, domain-weighted for `exam`

#### Scenario: Default question count
- **WHEN** a user starts without `limit`
- **THEN** up to 10 questions are selected for `topic` or `mixed`, and up to 65 for `exam`

#### Scenario: Missing topicId for topic mode
- **WHEN** `mode` is `topic` and no topic is given
- **THEN** the request is refused as invalid

#### Scenario: topicId outside topic mode
- **WHEN** a topic is given with `mode` other than `topic`
- **THEN** the request is refused as invalid

#### Scenario: Unknown topic
- **WHEN** the topic does not exist
- **THEN** the request is refused as not found

#### Scenario: No questions in scope
- **WHEN** no questions match the requested scope
- **THEN** the request is refused with a message and no attempt is created

### Requirement: Read quiz attempt
The system SHALL let a user read their attempt: its timing fields and `finishReason`, its ordered questions, its current answers, and, once completed, its result summary in the same shape as finishing returns. The attempt id in the URL is the source of truth for resuming an attempt.

#### Scenario: Another user's attempt
- **WHEN** a user opens an attempt they do not own
- **THEN** the response is the same as for an attempt that does not exist

#### Scenario: Completed attempt
- **WHEN** a user reads an attempt they already finished
- **THEN** the response includes the result summary, domain breakdown, and review

#### Scenario: In-progress attempt
- **WHEN** a user reads an attempt that is still in progress
- **THEN** there is no result summary

### Requirement: Submit answer
The system SHALL let a user answer a question of their attempt with a non-empty set of unique option ids. It SHALL score all-or-nothing (correct only when the selected set exactly equals the correct set), store the answer, and return correctness, the correct option ids, the explanation, and progress (`answeredCount` / `totalQuestions`), except where withheld during an exam.

#### Scenario: Correct multi-select answer
- **WHEN** the selected option set exactly matches the correct option set
- **THEN** the answer is stored as correct

#### Scenario: Partially correct multi-select answer
- **WHEN** the selection includes some but not all correct options, or any incorrect option
- **THEN** the answer is stored as incorrect

#### Scenario: Wrong selection count
- **WHEN** a `single` question gets other than exactly 1 option, or a `multi` question gets fewer than 2
- **THEN** the answer is refused as invalid and nothing is stored

#### Scenario: Option or question outside the attempt
- **WHEN** an option does not belong to the question, or the question is not part of the attempt
- **THEN** the answer is refused as invalid and nothing is stored

#### Scenario: Duplicate answer
- **WHEN** the question was already answered in a `topic` or `mixed` attempt
- **THEN** the answer is refused as a conflict and the first answer is kept

#### Scenario: Completed attempt
- **WHEN** the attempt is already completed
- **THEN** the answer is refused as a conflict

### Requirement: Finish attempt
The system SHALL let a user finish their attempt. It SHALL mark the attempt `completed`, set `finishedAt` and `finishReason` (`manual`, or `expired` for an exam past its deadline), and return a summary with `scorePercent = round(correctCount / totalQuestions * 100)` (unanswered count as incorrect), a per-domain breakdown, and a review of every question with selected vs correct options and explanations.

#### Scenario: Finish with unanswered questions
- **WHEN** a user finishes after answering 6 of 10 questions with 6 correct
- **THEN** `scorePercent` is 60

#### Scenario: Unanswered questions in the review
- **WHEN** a user finishes with unanswered questions
- **THEN** those questions appear in the review with an empty selection and are marked incorrect

#### Scenario: Domain breakdown
- **WHEN** an attempt with questions from two domains is finished
- **THEN** the breakdown lists each of those domains, ordered by domain `sortOrder`, with its question count, correct count, and `accuracyPercent = round(correct / questions * 100)`, counting unanswered questions as incorrect

#### Scenario: Manual finish
- **WHEN** a user finishes an attempt before any deadline
- **THEN** `finishReason` is `manual`

#### Scenario: Countdown reaches zero too early
- **WHEN** the page finishes an exam automatically because the device clock is wrong, before `expiresAt`
- **THEN** the finish is refused as a conflict, the attempt stays in progress, and the page shows the corrected remaining time

#### Scenario: Finish twice
- **WHEN** the attempt is already completed
- **THEN** the request is refused as a conflict and the stored result is unchanged

### Requirement: Quiz UI
The web app SHALL provide `/quiz/start` (mode/topic/limit form, preset via `?mode=topic&topic=<slug>`) and `/quiz/attempt/[attemptId]` (question card, immediate feedback panel, final summary with domain breakdown). Opening a completed attempt SHALL show its summary.

#### Scenario: Deep link from a recommendation
- **WHEN** a user opens `/quiz/start?mode=topic&topic=<slug>`
- **THEN** the form is pre-filled for a topic quiz on that topic

#### Scenario: Reopen a finished attempt
- **WHEN** a user reloads or revisits the page of a completed attempt
- **THEN** the summary is shown instead of the question view

#### Scenario: Attempt already completed elsewhere
- **WHEN** a user answers or finishes in one tab after the attempt was completed in another
- **THEN** the page shows the stored summary instead of an error

### Requirement: Question snapshot
When an attempt starts, the system SHALL store with it a full copy of each selected question: prompt, type, difficulty, tags, explanation, options with their ids and correctness, and its topic and domain. Reading, scoring, reviewing and aggregating an attempt SHALL use that copy only.

#### Scenario: Question edited after an attempt
- **WHEN** a question's prompt, options or correct answer change in the bank after an attempt was finished
- **THEN** the attempt's review and score are unchanged

#### Scenario: Question removed during an attempt
- **WHEN** a question is removed from the bank while an attempt containing it is in progress
- **THEN** it can still be answered, scored and reviewed in that attempt

### Requirement: Shuffled option order
The system SHALL shuffle each question's options once, when the attempt starts, and SHALL keep that order for the life of the attempt.

#### Scenario: Reload during an attempt
- **WHEN** a user reloads an attempt or reopens it after finishing
- **THEN** every question shows its options in the same order as before

#### Scenario: Two attempts with the same question
- **WHEN** many attempts containing the same question are started
- **THEN** the correct option does not always appear in the same position

### Requirement: Mistakes first in the summary
The summary SHALL list every question in the order of the attempt, with incorrect and unanswered questions unfolded and correct ones folded. Any of them can be folded or unfolded.

#### Scenario: Mixed result
- **WHEN** a user finishes a quiz with one correct and one incorrect answer
- **THEN** the incorrect question shows its options and explanation, and the correct one shows its prompt and result until it is unfolded
