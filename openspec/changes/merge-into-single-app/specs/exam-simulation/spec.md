# Spec Delta

## MODIFIED Requirements

### Requirement: Deadline enforcement
The system SHALL refuse, as a conflict, an answer to an `exam` attempt received more than 5 seconds after `expiresAt`, and SHALL finalize that attempt as described in "Automatic finalization of expired attempts".

#### Scenario: Answer within the grace window
- **WHEN** an answer arrives 3 seconds after `expiresAt`
- **THEN** it is accepted

#### Scenario: Answer after the grace window
- **WHEN** an answer arrives 6 seconds after `expiresAt`
- **THEN** it is refused as a conflict, it is not stored, and the attempt is completed with `finishReason` `expired`

### Requirement: Automatic finalization of expired attempts
An in-progress `exam` attempt past `expiresAt` plus the 5-second grace SHALL be completed with `finishReason` `expired` and `finishedAt` set to `expiresAt` when it is next read, answered, or finished, and before the owner's progress or recommendations are computed. Unanswered questions count as incorrect.

#### Scenario: Reload after time ran out
- **WHEN** a user reads an exam attempt whose deadline passed while the page was closed
- **THEN** the response shows status `completed`, `finishReason` `expired`, and the result summary

#### Scenario: Abandoned exam appears in progress
- **WHEN** a user abandons an exam attempt and later opens their progress dashboard after the deadline
- **THEN** the attempt is counted as a completed attempt in their progress

#### Scenario: Finish after time ran out
- **WHEN** a user finishes an exam attempt past its deadline that is still in progress
- **THEN** the summary is returned with `finishReason` `expired`
