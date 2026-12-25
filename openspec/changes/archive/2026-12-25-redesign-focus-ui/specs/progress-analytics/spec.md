# Spec Delta

## MODIFIED Requirements

### Requirement: Progress dashboard UI
The web app SHALL show all progress widgets on `/progress` (with `mode`, `from`, `to`, `recentLimit` filter controls), and accuracy per domain and the last 5 attempts on `/study`, with distinct loading, empty, and error states.

#### Scenario: Signed-in user opens the dashboard
- **WHEN** a signed-in user loads `/progress`
- **THEN** their progress is shown, honouring the filters in the URL

#### Scenario: Signed-out user opens the dashboard
- **WHEN** a visitor without a session loads `/progress`
- **THEN** they are sent to the login page

#### Scenario: Progress request fails
- **WHEN** progress cannot be computed on `/study`
- **THEN** the panel shows an error message and the rest of the page still renders

#### Scenario: Domain without answers
- **WHEN** a user has no answers in a domain
- **THEN** `/study` shows that domain as not started instead of 0%
