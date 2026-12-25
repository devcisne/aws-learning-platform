# progress-analytics Specification

## Purpose
Show authenticated users how they are performing from their completed quiz attempts: summary KPIs, recent attempts, and per-domain accuracy.

## Requirements

### Requirement: Progress endpoint
The system SHALL aggregate only the signed-in user's completed attempts into summary KPIs, recent completed attempts, and per-domain performance.

#### Scenario: User with completed attempts
- **WHEN** a user with completed attempts opens their progress
- **THEN** it includes summary KPIs, recent attempts, and per-domain accuracy derived from their answers

#### Scenario: Unauthenticated request
- **WHEN** there is no valid session
- **THEN** no progress data is returned and the visitor is sent to the login page

### Requirement: Progress filters
Progress SHALL accept optional filters: `mode` (`topic` | `mixed` | `exam`), `from` and `to` (calendar dates `YYYY-MM-DD` in UTC, applied to the attempt's `finishedAt`, both days included in full), and `recentLimit` (integer 1-50, default 10).

#### Scenario: Date range filter
- **WHEN** `from` and `to` are provided
- **THEN** only attempts finished from the start of `from` to the end of `to` are aggregated

#### Scenario: Attempt finished on the last day of the range
- **WHEN** `to` is `2026-12-24` and an attempt was finished at 15:00 UTC that day
- **THEN** the attempt is included

#### Scenario: Invalid filter values
- **WHEN** `mode` is not an allowed value, a date is not a valid calendar date, or `recentLimit` is outside 1-50
- **THEN** the page says which filter is invalid instead of showing unfiltered results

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
