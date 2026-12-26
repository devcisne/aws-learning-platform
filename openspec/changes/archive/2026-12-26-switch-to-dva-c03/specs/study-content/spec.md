# Spec Delta

## MODIFIED Requirements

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
