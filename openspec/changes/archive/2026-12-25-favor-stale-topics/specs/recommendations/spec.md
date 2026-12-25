# Spec Delta

## MODIFIED Requirements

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
