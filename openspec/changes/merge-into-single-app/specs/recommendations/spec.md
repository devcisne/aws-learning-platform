# Spec Delta

## MODIFIED Requirements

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
