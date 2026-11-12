# auth Specification

## Purpose
Email/password accounts with short-lived JWT access tokens and rotating refresh sessions. The web app mediates all auth through BFF route handlers so the refresh token is never exposed to browser JavaScript.

## Requirements

### Requirement: Registration
The system SHALL register a user with `email` (valid email), `name` (min 2 chars), and `password` (min 8 chars), store only a bcrypt hash of the password, assign the `student` role by default, and return an access token, a refresh token, and the user.

#### Scenario: Successful registration
- **WHEN** a client calls `POST /auth/register` with a new email and valid fields
- **THEN** the user is created and the response contains an access token, a refresh token, and the user profile

#### Scenario: Duplicate email
- **WHEN** a client registers with an email that already exists
- **THEN** the API responds 409 Conflict

#### Scenario: Invalid payload
- **WHEN** the email is malformed, the name is under 2 chars, or the password is under 8 chars
- **THEN** the API responds 400 Bad Request

### Requirement: Login
The system SHALL authenticate a user by email and password and issue a new access token and refresh session.

#### Scenario: Valid credentials
- **WHEN** a client calls `POST /auth/login` with a correct email and password
- **THEN** the response contains an access token, a refresh token, and the user profile

#### Scenario: Invalid credentials
- **WHEN** the email is unknown or the password does not match
- **THEN** the API responds 401 with the same generic message in both cases

### Requirement: Refresh token rotation and reuse detection
The system SHALL store only a hash of each refresh token, with an expiry (default 30 days, `REFRESH_TOKEN_EXPIRES_IN_SECONDS`). Every successful refresh SHALL revoke the presented session and issue a new one.

#### Scenario: Successful refresh
- **WHEN** a client calls `POST /auth/refresh` with a valid, unrevoked, unexpired refresh token
- **THEN** the old session is revoked, linked to its replacement, and a new access + refresh token pair is returned

#### Scenario: Reuse of a revoked refresh token
- **WHEN** a client presents a refresh token whose session is already revoked
- **THEN** all active sessions for that user are revoked and the API responds 401

#### Scenario: Expired or unknown refresh token
- **WHEN** the refresh token is unknown or expired
- **THEN** the API responds 401

### Requirement: Logout
The system SHALL revoke the presented refresh session on `POST /auth/logout`.

#### Scenario: Logout
- **WHEN** an authenticated client logs out
- **THEN** the refresh session is revoked and the web BFF clears the refresh cookie

### Requirement: Current user
The system SHALL return the authenticated user's profile from `GET /auth/me`, guarded by a valid Bearer access token.

#### Scenario: Valid access token
- **WHEN** a client calls `GET /auth/me` with a valid access token
- **THEN** the user profile is returned without password data

#### Scenario: Missing or invalid token
- **WHEN** the access token is missing, malformed, or expired
- **THEN** the API responds 401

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
