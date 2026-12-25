# Spec Delta

## ADDED Requirements

### Requirement: Mistakes first in the summary
The summary SHALL list every question in the order of the attempt, with incorrect and unanswered questions unfolded and correct ones folded. Any of them can be folded or unfolded.

#### Scenario: Mixed result
- **WHEN** a user finishes a quiz with one correct and one incorrect answer
- **THEN** the incorrect question shows its options and explanation, and the correct one shows its prompt and result until it is unfolded
