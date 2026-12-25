# Spec Delta

## MODIFIED Requirements

### Requirement: List exam domains with topics
The system SHALL list the exam's domains and their topics.

#### Scenario: Known exam
- **WHEN** a signed-in user opens `/study`
- **THEN** all four DVA-C02 domains are listed with their exam weight, and their topics are listed in the sidebar

#### Scenario: Unknown exam
- **WHEN** the domain slug in a study URL does not exist
- **THEN** a not-found page is shown

### Requirement: Study UI
The web app SHALL provide `/study`, `/study/domain/[domainSlug]`, and `/study/topic/[topicSlug]` pages with loading, empty, and error states. `/` SHALL lead to `/study`.

#### Scenario: Navigate to a lesson
- **WHEN** a user picks a domain, then a topic
- **THEN** the topic page renders that topic's lesson content

#### Scenario: Open the site address
- **WHEN** a signed-in user opens `/`
- **THEN** they are taken to `/study`
