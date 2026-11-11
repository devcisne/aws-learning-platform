# quiz-attempts Specification

## Purpose
Question bank and the quiz attempt lifecycle: start an attempt, answer questions one by one with immediate feedback and explanations, then finish with a scored review. All endpoints require authentication and act only on the caller's own attempts.

## Requirements

### Requirement: Question bank format
Each question SHALL belong to one topic and have a `questionType` (`single` | `multi`), prompt, explanation, difficulty (`easy` | `medium` | `hard`), tags, an `isActive` flag, and ordered options. Seeded questions SHALL follow the real exam format: `single` has 4 options with exactly 1 correct; `multi` has 5 options with at least 2 correct.

#### Scenario: Correct answers are not leaked
- **WHEN** questions are returned for an in-progress attempt
- **THEN** options include id, content, and sortOrder but not `isCorrect`, and the explanation is not included

### Requirement: Start quiz attempt
The system SHALL expose `POST /quiz-attempts/start` with `mode` (`topic` | `mixed` | `exam`), optional `topicId`, and optional `limit` (1-65, default 10). It SHALL randomly select up to `limit` active questions in scope, persist the attempt as `in_progress` with the selected questions in a fixed order, and return the attempt plus its questions.

#### Scenario: Topic quiz
- **WHEN** a user starts with `mode: topic` and an existing `topicId`
- **THEN** only active questions from that topic are selected

#### Scenario: Mixed or exam quiz
- **WHEN** a user starts with `mode: mixed` or `mode: exam`
- **THEN** active questions are selected across all topics

#### Scenario: Missing topicId for topic mode
- **WHEN** `mode` is `topic` and `topicId` is absent
- **THEN** the API responds 400

#### Scenario: topicId outside topic mode
- **WHEN** `topicId` is given with `mode` other than `topic`
- **THEN** the API responds 400

#### Scenario: Unknown topic
- **WHEN** `topicId` does not exist
- **THEN** the API responds 404

#### Scenario: No questions in scope
- **WHEN** no active questions match the requested scope
- **THEN** the API responds 400 and no attempt is created

### Requirement: Read quiz attempt
The system SHALL expose `GET /quiz-attempts/:attemptId`, returning the attempt, its ordered questions, and current answer state. The attempt id in the URL is the source of truth for resuming an attempt in the UI.

#### Scenario: Another user's attempt
- **WHEN** a user requests an attempt they do not own
- **THEN** the API responds 404

### Requirement: Submit answer
The system SHALL expose `POST /quiz-attempts/:attemptId/answer` with `questionId` and a non-empty, unique `selectedOptionIds` array. It SHALL score all-or-nothing (correct only when the selected set exactly equals the correct set; `scoreAwarded` is 1 or 0), persist the answer and selected options, and return correctness, the correct option ids, the explanation, and progress (`answeredCount` / `totalQuestions`).

#### Scenario: Correct multi-select answer
- **WHEN** the selected option set exactly matches the correct option set
- **THEN** `isCorrect` is true and `scoreAwarded` is 1

#### Scenario: Partially correct multi-select answer
- **WHEN** the selection includes some but not all correct options, or any incorrect option
- **THEN** `isCorrect` is false and `scoreAwarded` is 0

#### Scenario: Wrong selection count
- **WHEN** a `single` question gets other than exactly 1 option, or a `multi` question gets fewer than 2
- **THEN** the API responds 400

#### Scenario: Option or question outside the attempt
- **WHEN** an option does not belong to the question, or the question is not part of the attempt
- **THEN** the API responds 400

#### Scenario: Duplicate answer
- **WHEN** the question was already answered in this attempt
- **THEN** the API responds 409

#### Scenario: Completed attempt
- **WHEN** the attempt is already completed
- **THEN** the API responds 409

### Requirement: Finish attempt
The system SHALL expose `POST /quiz-attempts/:attemptId/finish`. It SHALL mark the attempt `completed`, set `finishedAt`, and return a summary with `scorePercent = round(correctCount / totalQuestions * 100)` (unanswered questions count as incorrect) plus a per-question review of selected vs correct options with explanations.

#### Scenario: Finish with unanswered questions
- **WHEN** a user finishes after answering 6 of 10 questions with 6 correct
- **THEN** `scorePercent` is 60

#### Scenario: Finish twice
- **WHEN** the attempt is already completed
- **THEN** the API responds 409

### Requirement: Quiz UI
The web app SHALL provide `/quiz/start` (mode/topic/limit form, preset via `?mode=topic&topicId=`) and `/quiz/attempt/[attemptId]` (question card, immediate feedback panel, final summary), using TanStack Query for server state.

#### Scenario: Deep link from a recommendation
- **WHEN** a user opens `/quiz/start?mode=topic&topicId=<id>`
- **THEN** the form is pre-filled for a topic quiz on that topic
