# study-content Specification

## Purpose
Browseable DVA-C02 learning structure (Exam -> Domain -> Topic -> Lesson) with Markdown lesson content, read from validated files in `content/dva-c02`.

## Requirements

### Requirement: Content hierarchy
The system SHALL model content as Exam -> Domains (unique `slug`, `weightPercent`) -> Topics (`slug` unique across the exam) -> Lessons (`slug` unique per topic, Markdown body, optional summary and AWS docs link). Content SHALL be read from files in the repository, and every level SHALL have a defined order.

#### Scenario: Ordered structure
- **WHEN** content is read at any level
- **THEN** items are returned in their defined order

#### Scenario: Two topics share a slug
- **WHEN** two topics in different domains use the same slug
- **THEN** content validation fails naming the slug

#### Scenario: Slug that is not kebab-case
- **WHEN** a domain, topic or lesson slug contains anything but lowercase letters, digits and single hyphens
- **THEN** content validation fails naming the slug and the file

### Requirement: List exam domains with topics
The system SHALL list the exam's domains and their topics.

#### Scenario: Known exam
- **WHEN** a signed-in user opens `/study`
- **THEN** all four DVA-C02 domains are listed with their exam weight, and their topics are listed in the sidebar

#### Scenario: Unknown exam
- **WHEN** the domain slug in a study URL does not exist
- **THEN** a not-found page is shown

### Requirement: List topic lessons
The system SHALL list a topic's lessons.

#### Scenario: Topic with lessons
- **WHEN** a signed-in user opens an existing topic
- **THEN** its lessons are shown in order

#### Scenario: Unknown topic
- **WHEN** the topic does not exist
- **THEN** a not-found page is shown

### Requirement: Study UI
The web app SHALL provide `/study`, `/study/domain/[domainSlug]`, and `/study/topic/[topicSlug]` pages with loading, empty, and error states. `/` SHALL lead to `/study`.

#### Scenario: Navigate to a lesson
- **WHEN** a user picks a domain, then a topic
- **THEN** the topic page renders that topic's lesson content

#### Scenario: Open the site address
- **WHEN** a signed-in user opens `/`
- **THEN** they are taken to `/study`
