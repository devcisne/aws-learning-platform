# Spec Delta

## MODIFIED Requirements

### Requirement: BFF-mediated session handling
The web app SHALL keep the refresh token in an HttpOnly, SameSite=Lax cookie (Secure in production). Its authenticated `/api/**` route handlers SHALL forward the caller's bearer access token when one is supplied, and SHALL refresh from the cookie only when none is. Server-side rendering SHALL NOT rotate the refresh token, because a rotated cookie cannot reach the browser from a server render.

#### Scenario: Missing refresh cookie
- **WHEN** a protected BFF route is called with neither a bearer access token nor a refresh cookie
- **THEN** the BFF responds 401 without calling the protected API endpoint

#### Scenario: Bearer token supplied
- **WHEN** a protected BFF route is called with an `Authorization: Bearer` access token
- **THEN** the BFF forwards that token to the API and does not rotate the refresh token

#### Scenario: Expired bearer token
- **WHEN** the forwarded access token is rejected by the API with 401
- **THEN** the BFF returns that 401 unchanged, so the browser refreshes its session through `/api/auth/refresh` and retries

#### Scenario: Reload after visiting the study pages
- **WHEN** a signed-in user opens `/study` or `/progress` and then reloads or navigates with a full page load
- **THEN** they are still signed in and their other sessions are not revoked
