# recommendations Specification

## Purpose
Turn a user's answer history into deterministic, explainable "study next" recommendations per topic, each with direct remediation actions.

## Requirements

### Requirement: Recommendations endpoint
The system SHALL produce recommendations for the signed-in user with optional `limit` (1-20, default 5), `mode` (`topic` | `mixed` | `exam`), and `minAnswered` (1-100, default 3). It SHALL aggregate the user's answers from completed attempts by topic (optionally filtered by attempt mode) and return `generatedAt`, a summary (`consideredTopics`, `returnedTopics`, applied filtering), and the recommendations.

#### Scenario: Invalid query values
- **WHEN** `limit`, `minAnswered`, or `mode` is outside its allowed range or values
- **THEN** the request is refused as invalid

#### Scenario: Unauthenticated request
- **WHEN** there is no valid session
- **THEN** no recommendations are returned

#### Scenario: Topic no longer in the catalog
- **WHEN** a user has answers for a topic that was removed from the content
- **THEN** that topic is not recommended

### Requirement: Priority scoring
For each topic, the system SHALL compute:
- `accuracyPercent = round(correct / answered * 100)`
- `weaknessScore = 100 - accuracyPercent`
- `stalenessScore = min(days, 30) / 30 * 100`, where `days` is the number of whole days since the last answer
- `priorityScore = round(0.8*weaknessScore + 0.2*stalenessScore)`

Confidence SHALL be `high` for >=20 answers, `medium` for >=8, otherwise `low`.

#### Scenario: Weak, recently practiced topic ranks higher
- **WHEN** two topics have equal answer volume and recency but different accuracy
- **THEN** the lower-accuracy topic has the higher `priorityScore`

#### Scenario: Topic left alone ranks higher
- **WHEN** two topics have equal accuracy, one last practiced yesterday and the other a month ago
- **THEN** the one practiced a month ago has the higher `priorityScore`

#### Scenario: Number of answers does not matter
- **WHEN** two topics have equal accuracy and were last practiced on the same day, one with 5 answers and the other with 50
- **THEN** both have the same `priorityScore`

### Requirement: Filtering, ordering, and tie-breaks
The system SHALL exclude topics with fewer than `minAnswered` answers, sort by `priorityScore` desc, then `answeredCount` desc, then `topicTitle` asc, and return at most `limit` items.

#### Scenario: Insufficient history
- **WHEN** no topic meets `minAnswered`
- **THEN** the recommendations list is empty and this is not treated as an error

### Requirement: Explainable output with actions
Each recommendation SHALL include topic and domain slugs and titles, `priorityScore`, `confidence`, a human-readable `rationale` (e.g. "42% accuracy over 19 questions; last attempted 6 days ago."), stats, and links to review the topic (`/study/topic/<topicSlug>`) and retry it (`/quiz/start?mode=topic&topic=<topicSlug>`).

#### Scenario: Retry from a recommendation card
- **WHEN** a user clicks retry on a recommendation card
- **THEN** they land on the quiz start form preset to a topic quiz for that topic

### Requirement: Recommendations UI
`/study` SHALL lead with the first recommendation as the next step, with its rationale and a link to a quiz on that topic, followed by up to 4 further recommendations, and SHALL have loading, empty (insufficient history, with a CTA to take a quiz), and error states.

#### Scenario: New user
- **WHEN** a user with no completed attempts opens `/study`
- **THEN** the recommendations area shows the empty state instead of an error

#### Scenario: User with history
- **WHEN** a user with at least one recommendation opens `/study`
- **THEN** the first one is shown as the next step and links to the quiz start form preset to its topic
