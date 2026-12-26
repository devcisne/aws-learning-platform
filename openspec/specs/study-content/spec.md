# study-content Specification

## Purpose
Browseable DVA-C03 learning structure (Exam -> Domain -> Topic -> Lesson) with Markdown lesson content, read from validated files in `content/dva-c03`.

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
- **THEN** all four DVA-C03 domains are listed with their exam weight, and their topics are listed in the sidebar

#### Scenario: Unknown exam
- **WHEN** the domain slug in a study URL does not exist
- **THEN** a not-found page is shown

### Requirement: List topic lessons
The system SHALL list a topic's lessons with their titles and summaries, each leading to its own page.

#### Scenario: Topic with lessons
- **WHEN** a signed-in user opens an existing topic
- **THEN** its lessons are listed in order as links, with a way to start a quiz on the topic

#### Scenario: Unknown topic
- **WHEN** the topic does not exist
- **THEN** a not-found page is shown

### Requirement: Study UI
The web app SHALL provide `/study`, `/study/domain/[domainSlug]`, `/study/topic/[topicSlug]`, and `/study/topic/[topicSlug]/[lessonSlug]` pages with loading, empty, and error states. `/` SHALL lead to `/study`. A lesson page SHALL show one lesson, lead back to its topic, and lead to the previous and next lesson of the topic where there is one. The sidebar SHALL mark the lesson's topic.

#### Scenario: Navigate to a lesson
- **WHEN** a user picks a domain, then a topic, then a lesson
- **THEN** that lesson's content is shown on its own page

#### Scenario: Open the site address
- **WHEN** a signed-in user opens `/`
- **THEN** they are taken to `/study`

#### Scenario: Move through a topic
- **WHEN** a user follows the next link on a lesson page
- **THEN** the following lesson of the topic is shown, and the last lesson offers the topic's quiz instead

#### Scenario: Unknown lesson
- **WHEN** the topic has no lesson with the slug in the URL
- **THEN** a not-found page is shown
