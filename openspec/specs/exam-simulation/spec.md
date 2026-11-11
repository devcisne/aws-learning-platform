# exam-simulation Specification

## Purpose
Lets users rehearse the real DVA-C02 exam: a timed, domain-weighted attempt with no feedback until it ends and a results breakdown by domain.

## Requirements

### Requirement: Domain-weighted question selection
For `exam` mode the system SHALL allocate the requested question count across the exam's domains in proportion to `weightPercent` (largest-remainder rounding, ties broken by domain `sortOrder`), pick each domain's share at random from its active questions, and fill any shortfall at random from the remaining active questions. Domains without a weight get no reserved share.

#### Scenario: Full bank
- **WHEN** an exam attempt of 10 questions starts and domains are weighted 32/26/24/18 with enough questions in each
- **THEN** the attempt holds 3, 3, 2, and 2 questions from those domains respectively

#### Scenario: Domain runs short
- **WHEN** a domain's share is 3 but it has only 1 active question
- **THEN** that 1 question is included and the 2 missing slots are filled with random active questions from other domains

#### Scenario: Bank smaller than requested count
- **WHEN** an exam attempt requests 65 questions and only 5 active questions exist
- **THEN** the attempt is created with all 5 questions and `totalQuestions` is 5

### Requirement: Exam time limit
When an `exam` attempt starts, the system SHALL set `timeLimitSeconds = 120 × totalQuestions` and store `expiresAt = startedAt + timeLimitSeconds`. Start and read responses SHALL include `timeLimitSeconds`, `expiresAt`, and the server's current time (`serverTime`) so clients can show an accurate countdown. Non-exam attempts have no time limit (`null` fields).

#### Scenario: 65-question exam
- **WHEN** an exam attempt starts with 65 questions
- **THEN** `timeLimitSeconds` is 7800 and `expiresAt` is 130 minutes after `startedAt`

#### Scenario: Topic attempt
- **WHEN** a topic attempt starts
- **THEN** `timeLimitSeconds` and `expiresAt` are `null`

### Requirement: Deadline enforcement
The system SHALL reject an answer to an `exam` attempt received more than 5 seconds after `expiresAt` with 409 Conflict, and SHALL finalize that attempt as described in "Automatic finalization of expired attempts".

#### Scenario: Answer within the grace window
- **WHEN** an answer arrives 3 seconds after `expiresAt`
- **THEN** it is accepted

#### Scenario: Answer after the grace window
- **WHEN** an answer arrives 6 seconds after `expiresAt`
- **THEN** the API responds 409, the answer is not stored, and the attempt is completed with `finishReason` `expired`

### Requirement: Automatic finalization of expired attempts
An in-progress `exam` attempt past `expiresAt` plus the 5-second grace SHALL be completed with `finishReason` `expired` and `finishedAt` set to `expiresAt` when it is next read, answered, or finished, and before the owner's progress or recommendations are computed. Unanswered questions count as incorrect.

#### Scenario: Reload after time ran out
- **WHEN** a user reads an exam attempt whose deadline passed while the page was closed
- **THEN** the response shows status `completed`, `finishReason` `expired`, and the result summary

#### Scenario: Abandoned exam appears in progress
- **WHEN** a user abandons an exam attempt and later opens their progress dashboard after the deadline
- **THEN** the attempt is counted as a completed attempt in their progress

#### Scenario: Finish after time ran out
- **WHEN** a user calls finish on an exam attempt past its deadline that is still in progress
- **THEN** the API responds 200 with the summary and `finishReason` `expired`

### Requirement: Feedback withheld during an exam
While an `exam` attempt is in progress, the system SHALL NOT reveal correctness, score, correct options, or explanations, neither in the answer response (which SHALL set `feedbackWithheld: true`) nor when the attempt is read. They SHALL be revealed once the attempt is completed.

#### Scenario: Submitting an exam answer
- **WHEN** a user answers a question in an in-progress exam attempt
- **THEN** the response confirms the stored selection and progress with `feedbackWithheld: true` and contains no correctness, score, correct options, or explanation

#### Scenario: Reading an in-progress exam
- **WHEN** a user reads an in-progress exam attempt with answered questions
- **THEN** each answer shows only the selected options

#### Scenario: Reading a completed exam
- **WHEN** a user reads a completed exam attempt
- **THEN** correctness, correct options, and explanations are included for every answered question

### Requirement: Changeable exam answers
While an `exam` attempt is in progress and within its deadline, the system SHALL let the user re-submit an answer to an already-answered question, replacing the previous selection and re-scoring it. The selection-count and option-validity rules for answers still apply.

#### Scenario: Change an answer
- **WHEN** a user re-submits a different selection for a question they already answered in an exam attempt
- **THEN** the new selection replaces the old one, `answeredCount` does not increase, and the stored correctness reflects the new selection

### Requirement: Timed exam UI
For `exam` attempts, the attempt page SHALL show a countdown to `expiresAt` corrected for the offset between client clock and `serverTime`, hide per-question feedback, allow changing answers, show how many questions are answered, and finish the attempt automatically when the countdown reaches zero. Selecting `exam` on the start form SHALL default the question count to 65.

#### Scenario: Countdown reaches zero
- **WHEN** the countdown hits zero while the attempt page is open
- **THEN** the page finishes the attempt and shows the summary, marked as ended because time ran out

#### Scenario: Page reload during an exam
- **WHEN** a user reloads the page mid-exam
- **THEN** the countdown resumes from the server deadline rather than restarting, and earlier selections are shown

#### Scenario: Choosing exam mode
- **WHEN** a user selects `exam` on the quiz start form
- **THEN** the question count is set to 65
