# progress-analytics Specification

## Purpose
Show authenticated users how they are performing from their completed quiz attempts: summary KPIs, recent attempts, and per-domain accuracy.

## Requirements

### Requirement: Progress endpoint
The system SHALL expose authenticated `GET /me/progress`, aggregating only the caller's data into summary KPIs, recent completed attempts, and per-domain performance.

#### Scenario: User with completed attempts
- **WHEN** a user with completed attempts requests their progress
- **THEN** the response includes summary KPIs, recent attempts, and per-domain accuracy derived from their answers

#### Scenario: Unauthenticated request
- **WHEN** no valid access token is provided
- **THEN** the API responds 401

### Requirement: Progress filters
The endpoint SHALL accept optional query filters: `mode` (`topic` | `mixed` | `exam`), `from` and `to` (ISO date strings, applied to the attempt's `finishedAt`, inclusive), and `recentLimit` (integer 1-50, default 10).

#### Scenario: Date range filter
- **WHEN** `from` and `to` are provided
- **THEN** only attempts finished within that range are aggregated

#### Scenario: Invalid filter values
- **WHEN** `mode` is not an allowed value, a date is not ISO-formatted, or `recentLimit` is outside 1-50
- **THEN** the API responds 400

### Requirement: Progress dashboard UI
The web app SHALL render progress widgets on `/progress` (with `mode`, `from`, `to`, `recentLimit` filter controls) and on `/study`. The signed-in user's progress SHALL be fetched in the browser with their in-memory access token, not during server rendering, and the panel SHALL show distinct loading, signed-out, and error states.

#### Scenario: Signed-in user opens the dashboard
- **WHEN** an authenticated user loads `/progress`
- **THEN** their progress is fetched in the browser and rendered, honouring the filters in the URL

#### Scenario: Signed-out user opens the dashboard
- **WHEN** a user without a session loads `/progress`
- **THEN** the page asks them to log in instead of showing an error

#### Scenario: Progress request fails
- **WHEN** the progress request fails with a non-401 error
- **THEN** the panel shows an error message and the rest of the page still renders
