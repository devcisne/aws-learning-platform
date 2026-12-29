## ADDED Requirements

### Requirement: Lesson freshness check
The check command SHALL report every lesson whose listed source pages differ from the fingerprints recorded when the lesson was last reviewed, and SHALL exit non-zero when any lesson needs review. It SHALL also report a lesson that has never been reviewed, has no listed sources, or lists a page that is not in the source manifest. A review command SHALL record the current fingerprints for the lessons named.

#### Scenario: Source page changed
- **WHEN** a page listed by a lesson has a different fingerprint than the one recorded for it
- **THEN** the lesson and the source are reported and the command exits non-zero

#### Scenario: Lesson reviewed
- **WHEN** the review command is run for that lesson and then the check
- **THEN** the lesson is no longer reported

#### Scenario: Unlisted page
- **WHEN** a lesson lists a documentation URL that is not in the source manifest
- **THEN** the check reports the lesson and the URL

#### Scenario: Unknown lesson
- **WHEN** the review command names a lesson that does not exist
- **THEN** it fails naming the lesson and records nothing
