# Spec Delta

## MODIFIED Requirements

### Requirement: Recommendations UI
`/study` SHALL lead with the first recommendation as the next step, with its rationale and a link to a quiz on that topic, followed by up to 4 further recommendations, and SHALL have loading, empty (insufficient history, with a CTA to take a quiz), and error states.

#### Scenario: New user
- **WHEN** a user with no completed attempts opens `/study`
- **THEN** the recommendations area shows the empty state instead of an error

#### Scenario: User with history
- **WHEN** a user with at least one recommendation opens `/study`
- **THEN** the first one is shown as the next step and links to the quiz start form preset to its topic
