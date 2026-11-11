# study-content Specification

## Purpose
Browseable DVA-C02 learning structure (Exam -> Domain -> Topic -> Lesson) with markdown lesson content, seeded from `apps/api/src/seeds/dva-c02.seed.ts`.

## Requirements

### Requirement: Content hierarchy
The system SHALL model content as Exam (unique `code`) -> Domains (unique `slug` per exam, optional `weightPercent`) -> Topics (unique `slug` per domain) -> Lessons (unique `slug` per topic, `contentMarkdown`, optional `summary` and `awsDocsUrl`, `isPublished`). Every level SHALL be ordered by `sortOrder`.

#### Scenario: Ordered structure
- **WHEN** content is read at any level
- **THEN** items are returned in ascending `sortOrder`

### Requirement: List exam domains with topics
The system SHALL expose `GET /exam/:code/domains`, returning the exam's domains and their topics.

#### Scenario: Known exam
- **WHEN** a client requests `GET /exam/dva-c02/domains`
- **THEN** the response lists the DVA-C02 domains with their topics

#### Scenario: Unknown exam
- **WHEN** the exam code does not exist
- **THEN** the API responds 404

### Requirement: List topic lessons
The system SHALL expose `GET /topics/:id/lessons`, returning only published lessons for the topic.

#### Scenario: Topic with lessons
- **WHEN** a client requests lessons for an existing topic
- **THEN** only lessons with `isPublished = true` are returned

#### Scenario: Unknown topic
- **WHEN** the topic does not exist
- **THEN** the API responds 404

### Requirement: Study UI
The web app SHALL provide `/study`, `/study/domain/[domainId]`, and `/study/topic/[topicId]` pages backed by the live API, with loading, empty, and error states.

#### Scenario: Navigate to a lesson
- **WHEN** a user picks a domain, then a topic
- **THEN** the topic page renders that topic's published lesson content
