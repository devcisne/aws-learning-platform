# Spec Delta

## ADDED Requirements

### Requirement: Permanent option ids
Every option SHALL have an id that is unique within its question. An id SHALL keep identifying the same option when options are edited or reordered.

#### Scenario: Missing or repeated option id
- **WHEN** an option has no id, or two options of a question share one
- **THEN** validation fails naming the question key

#### Scenario: Options reordered in the file
- **WHEN** a question's options are reordered without changing their ids
- **THEN** validation passes and earlier attempts are unaffected

### Requirement: Invalid content stops the app
The app SHALL validate the content when it starts and SHALL refuse to start when any validation rule fails.

#### Scenario: Invalid question
- **WHEN** the app starts with a question that breaks a validation rule
- **THEN** it exits with an error naming the question key and the rule

#### Scenario: Stale question
- **WHEN** the app starts with a question whose cited documentation has changed
- **THEN** it starts normally and the question remains available in quizzes

## MODIFIED Requirements

### Requirement: Exam blueprint
The repository SHALL contain a blueprint derived from the official DVA-C02 exam guide listing each domain (slug, title, weight percent) and its task statements, together with the guide's URL and content hash. The app SHALL take its domains, their weights and their order from this blueprint.

#### Scenario: Seeding domains
- **WHEN** the app starts
- **THEN** every blueprint domain is available with the blueprint's title, weight, and order

#### Scenario: Weight changed in the blueprint
- **WHEN** a domain's weight is changed in the blueprint and the app restarts
- **THEN** new exam attempts use the new weight

## REMOVED Requirements

### Requirement: Review flags on stale questions
**Reason**: Questions are no longer copied to the database, so there is nowhere to store a flag. The freshness check already reports the same questions from the files.
**Migration**: Use `pnpm content:check`.

### Requirement: Safe reseeding
**Reason**: There is no seeding. Attempt history is protected by the question copy stored with each attempt.
**Migration**: None. Edit the content files and restart the app.
