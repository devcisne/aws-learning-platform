# question-bank Specification

## Purpose
Keeps the DVA-C02 question bank grounded in current official AWS documentation: every question is traceable to the exam blueprint and to the documentation sections it was written from, its format is validated, changes in those sections are detected, and reseeding never loses attempt history.

## Requirements

### Requirement: Exam blueprint
The repository SHALL contain a blueprint derived from the official DVA-C02 exam guide listing each domain (slug, title, weight percent) and its task statements, together with the guide's URL and content hash. Domains and their weights SHALL be seeded from this blueprint.

#### Scenario: Seeding domains
- **WHEN** the seed runs against an empty database
- **THEN** every blueprint domain exists with the blueprint's title, weight, and order

#### Scenario: Weight changed in the blueprint
- **WHEN** a domain's weight is changed in the blueprint and the seed runs again
- **THEN** the existing domain row is updated in place

### Requirement: Documentation source manifest
The repository SHALL list every documentation page questions may cite in a source manifest, each with a stable id, its AWS Markdown URL, and title. Only manifest sources SHALL be fetched or cited.

#### Scenario: Citation of an unlisted source
- **WHEN** a question cites a source id that is not in the manifest
- **THEN** validation fails naming the question key and the unknown source

### Requirement: Polite source fetching
The fetch command SHALL identify itself with a descriptive User-Agent, send at most one request per second, use conditional requests (`If-None-Match`) when an ETag is known, and refuse any manifest URL disallowed by `robots.txt`.

#### Scenario: Unchanged page
- **WHEN** a source responds 304 Not Modified
- **THEN** its cached text and recorded hashes are kept and it is reported as unchanged

#### Scenario: Disallowed URL
- **WHEN** a manifest URL matches a `robots.txt` disallow rule
- **THEN** it is not requested and is reported as skipped

#### Scenario: Fetch failure
- **WHEN** a source request fails or returns a non-2xx, non-304 status
- **THEN** its previous lock entry is kept, the failure is reported with the status, and the command exits non-zero after processing the remaining sources

### Requirement: Section hashes in the lock file
After fetching, the system SHALL record for each source its fetch time, ETag, Last-Modified, and a hash of each section (split at the page's anchors and headings) in a committed lock file. Full page text SHALL only be cached locally and never committed.

#### Scenario: One section changes
- **WHEN** AWS edits a single section of a cached page and the fetch runs
- **THEN** only that section's hash changes in the lock file

### Requirement: Unique section anchors
Sections within a page SHALL have unique anchors so that every section's hash is recorded. The first section with a given anchor SHALL keep it; later sections with the same anchor SHALL receive a numeric suffix (`-2`, `-3`, ...) in document order. A generated anchor SHALL NOT equal any other anchor on the page, and an explicit anchor that is not repeated SHALL keep its exact name. Pages without repeated anchors SHALL produce the same anchors and hashes as before.

#### Scenario: Repeated headings
- **WHEN** a page has three sections whose headings resolve to the anchor `example`
- **THEN** their anchors are `example`, `example-2`, and `example-3` in document order

#### Scenario: Edit to the first of two same-named sections
- **WHEN** only the first of two sections with the same heading is edited and the fetch runs
- **THEN** the hash of the first section's anchor changes and the second section's hash does not

#### Scenario: Generated anchor collides with an explicit one
- **WHEN** two sections resolve to `example` and a later section has the explicit anchor `example-2`
- **THEN** the second section is given `example-3` and the explicit section keeps `example-2`

### Requirement: Question provenance
Every bank question SHALL have a unique stable key, belong to a topic, map to a blueprint task statement, and cite at least one manifest source section together with that section's hash at the time the question was written.

#### Scenario: Missing citation
- **WHEN** a question has no source citation
- **THEN** validation fails naming the question key

#### Scenario: Unknown section anchor
- **WHEN** a question cites an anchor that does not exist in the lock file for that source
- **THEN** validation fails naming the question key, source, and anchor

### Requirement: Question format validation
An automated test SHALL fail when any bank question breaks the exam format (`single`: 4 options with exactly 1 correct; `multi`: 5 options with at least 2 correct), reuses a key, references an unknown topic or task statement, or has an empty prompt, explanation, or tag list. A `multi` question with every option correct SHALL be rejected as a format error.

#### Scenario: Every option correct
- **WHEN** a `multi` question marks all five options correct
- **THEN** the validation test fails with rule `format`

#### Scenario: Multi-answer question with one correct option
- **WHEN** a `multi` question marks only one option correct
- **THEN** the validation test fails naming the question key and the rule broken

#### Scenario: Valid bank
- **WHEN** every question meets the rules
- **THEN** the validation test passes

### Requirement: Select-count label
A `multi` prompt SHALL end with `(Select TWO.)`, `(Select THREE.)`, or `(Select FOUR.)` matching its number of correct options, and a `single` prompt SHALL NOT contain a `(Select ...)` label. Violations SHALL be reported under the rule `select-count` with the expected and actual label.

#### Scenario: Multi-answer question missing its select label
- **WHEN** a `multi` question with two correct options has a prompt that does not end with `(Select TWO.)`
- **THEN** the validation test fails with rule `select-count` naming the question key and the expected and actual label

#### Scenario: Select label does not match the correct count
- **WHEN** a `multi` question with three correct options ends its prompt with `(Select TWO.)`
- **THEN** the validation test fails with rule `select-count` stating `(Select THREE.)` was expected

#### Scenario: Select label on a single-answer question
- **WHEN** a `single` question's prompt contains a `(Select ...)` label
- **THEN** the validation test fails with rule `select-count`

### Requirement: Freshness check
The check command SHALL report every question with a cited section whose current lock hash differs from the cited hash, or whose section no longer exists, listing the question key, source, and anchor, and SHALL exit non-zero when any question is stale.

#### Scenario: Source section changed
- **WHEN** a cited section's hash in the lock file differs from the hash the question cites
- **THEN** the question is reported as stale and the command exits non-zero

#### Scenario: Everything current
- **WHEN** all cited hashes match the lock file
- **THEN** the command reports no stale questions and exits zero

### Requirement: Review flags on stale questions
When seeding, the system SHALL mark a stale question `needsReview` with a reason naming the changed sections, keep it active in quizzes, and clear the flag once its citations match the lock file again.

#### Scenario: Stale question seeded
- **WHEN** the seed runs while a question's cited section has changed
- **THEN** the question row has `needsReview` set with the reason and is still selectable in quizzes

#### Scenario: Question re-derived
- **WHEN** the question's citations are updated to the current hashes and the seed runs
- **THEN** `needsReview` is cleared

### Requirement: Safe reseeding
The seeder SHALL upsert questions by key, updating prompt, explanation, difficulty, tags, options, and citations in place so question and option ids are preserved; deactivate questions removed from the seed instead of deleting them; and refuse a change in a question's option count unless the key changes.

#### Scenario: Edited question
- **WHEN** a question's explanation and an option's text are edited and the seed runs
- **THEN** the same question and option rows are updated and earlier attempt answers still reference them

#### Scenario: Removed question
- **WHEN** a question is removed from the seed and the seed runs
- **THEN** its row is kept with `isActive` false, so it no longer appears in new quizzes

#### Scenario: Seeding twice
- **WHEN** the seed runs twice without content changes
- **THEN** no rows are added or changed the second time

#### Scenario: Existing database without keys
- **WHEN** the seed runs against a database whose questions predate keys
- **THEN** each existing question is matched by topic and prompt, assigned its key, and updated in place rather than duplicated

#### Scenario: Option count changed under the same key
- **WHEN** a question's option count changes but its key does not
- **THEN** the seed fails with an error naming the key and no rows are changed
