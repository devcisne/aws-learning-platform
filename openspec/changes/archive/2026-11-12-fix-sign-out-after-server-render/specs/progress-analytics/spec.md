# Spec Delta

## ADDED Requirements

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

## REMOVED Requirements

### Requirement: Progress UI
**Reason**: It required server-side fetches to forward the browser's cookies to the BFF. Each such fetch rotates the refresh token without the new cookie reaching the browser, which signs the user out on their next page load.
**Migration**: Replaced by "Progress dashboard UI", which fetches progress in the browser with the in-memory access token.
