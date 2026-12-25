# Spec Delta

## MODIFIED Requirements

### Requirement: Signed-in user
The system SHALL identify the signed-in user from the session cookie and SHALL never expose password data to the browser.

#### Scenario: Valid session
- **WHEN** a signed-in user opens any page other than a running attempt
- **THEN** the page shows their name and contains no password data

#### Scenario: Missing or invalid session
- **WHEN** the session is missing, unknown, or expired
- **THEN** the visitor is treated as signed out
