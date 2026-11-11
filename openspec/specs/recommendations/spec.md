# recommendations Specification

## Purpose
Turn a user's answer history into deterministic, explainable "study next" recommendations per topic, each with direct remediation actions.

## Requirements

### Requirement: Recommendations endpoint
The system SHALL expose authenticated `GET /me/recommendations` with optional `limit` (1-20, default 5), `mode` (`topic` | `mixed` | `exam`), and `minAnswered` (1-100, default 3). It SHALL aggregate the caller's answers from completed attempts by topic (optionally filtered by attempt mode) and return `generatedAt`, a summary (`consideredTopics`, `returnedTopics`, applied filtering), and the recommendations.

#### Scenario: Invalid query values
- **WHEN** `limit`, `minAnswered`, or `mode` is outside its allowed range or values
- **THEN** the API responds 400

#### Scenario: Unauthenticated request
- **WHEN** no valid access token is provided
- **THEN** the API responds 401

### Requirement: Priority scoring
For each topic, the system SHALL compute:
- `accuracyPercent = round(correct / answered * 100)`
- `weaknessScore = 100 - accuracyPercent`
- `volumeScore = clamp(log2(answered + 1) * 20, 0, 20)`
- `recencyScore` from days since the last answer: <=3 -> 20, <=7 -> 14, <=14 -> 8, otherwise 4; unknown -> 0
- `priorityScore = round(clamp(0.6*weakness + 0.25*volume + 0.15*recency, 0, 100))`

Confidence SHALL be `high` for >=20 answers, `medium` for >=8, otherwise `low`.

#### Scenario: Weak, recently practiced topic ranks higher
- **WHEN** two topics have equal answer volume and recency but different accuracy
- **THEN** the lower-accuracy topic has the higher `priorityScore`

### Requirement: Filtering, ordering, and tie-breaks
The system SHALL exclude topics with fewer than `minAnswered` answers, sort by `priorityScore` desc, then `answeredCount` desc, then `topicTitle` asc, and return at most `limit` items.

#### Scenario: Insufficient history
- **WHEN** no topic meets `minAnswered`
- **THEN** the API responds 200 with an empty `recommendations` list (empty-success, not an error)

### Requirement: Explainable output with actions
Each recommendation SHALL include topic/domain ids and titles, `priorityScore`, `confidence`, a human-readable `rationale` (e.g. "42% accuracy over 19 questions; last attempted 6 days ago."), stats, and actions `reviewTopicHref = /study/topic/<topicId>` and `retryQuizHref = /quiz/start?mode=topic&topicId=<topicId>`.

#### Scenario: Retry from a recommendation card
- **WHEN** a user clicks retry on a recommendation card
- **THEN** they land on the quiz start form preset to a topic quiz for that topic

### Requirement: Recommendations UI
The web app SHALL render recommendation cards on `/study` with loading, empty (insufficient history, with a CTA to take a quiz), and error states.

#### Scenario: New user
- **WHEN** a user with no completed attempts opens `/study`
- **THEN** the recommendations area shows the empty state instead of an error
