# Spec Delta

## ADDED Requirements

### Requirement: Session cookie
On login or registration the system SHALL create a session valid for 30 days and send its random token only in an HttpOnly, SameSite=Lax cookie that is Secure in production. The system SHALL store only a hash of the token.

#### Scenario: Signed in after a reload
- **WHEN** a signed-in user reloads the page or opens the app in several tabs at once
- **THEN** every tab is signed in and no session is revoked

#### Scenario: Expired session
- **WHEN** a request presents a session older than 30 days
- **THEN** the user is treated as signed out

#### Scenario: Unknown token
- **WHEN** a request presents a token that matches no session
- **THEN** the user is treated as signed out

### Requirement: Access control
Every page except login and registration SHALL require a session. Every operation that reads or changes user data SHALL check the session itself, independently of the page that calls it, and SHALL act only on the signed-in user's data.

#### Scenario: Signed-out visitor
- **WHEN** a visitor without a session opens a study, quiz or progress page
- **THEN** they are redirected to the login page

#### Scenario: Operation called without a session
- **WHEN** a quiz operation is called directly without a valid session
- **THEN** it is refused and nothing is changed

### Requirement: Registration setting
Registration SHALL be disabled unless the `ALLOW_SIGNUP` setting is `true`. The setting SHALL be enforced when the registration is submitted, not only by hiding the form.

#### Scenario: Registration disabled
- **WHEN** `ALLOW_SIGNUP` is not `true` and a registration is submitted directly
- **THEN** it is refused and no account is created

#### Scenario: Login page while registration is disabled
- **WHEN** a visitor opens the login page and `ALLOW_SIGNUP` is not `true`
- **THEN** no link to registration is shown

### Requirement: Account command
The system SHALL provide a command that creates an account, or sets a new password for an existing one, by email. It SHALL read the password without displaying it or accepting it as a command argument.

#### Scenario: Create the first account
- **WHEN** the command runs with an email that has no account and a valid password is entered
- **THEN** the account exists and can log in while registration is disabled

#### Scenario: Reset a password
- **WHEN** the command runs for an existing email
- **THEN** the password is replaced and all of that user's sessions are ended

### Requirement: Signed-in user
The system SHALL identify the signed-in user from the session cookie and SHALL never expose password data to the browser.

#### Scenario: Valid session
- **WHEN** a signed-in user opens any page
- **THEN** the page shows their name and contains no password data

#### Scenario: Missing or invalid session
- **WHEN** the session is missing, unknown, or expired
- **THEN** the visitor is treated as signed out

## MODIFIED Requirements

### Requirement: Registration
When registration is enabled, the system SHALL register a user with `email` (valid email, compared case-insensitively), `name` (min 2 chars), and `password` (min 8 chars), store only a bcrypt hash of the password, and sign the user in.

#### Scenario: Successful registration
- **WHEN** a visitor registers with a new email and valid fields
- **THEN** the user is created and signed in

#### Scenario: Duplicate email
- **WHEN** a visitor registers with an email that already exists
- **THEN** the registration is refused with a message and no account is created

#### Scenario: Invalid payload
- **WHEN** the email is malformed, the name is under 2 chars, or the password is under 8 chars
- **THEN** the registration is refused with a message naming the invalid field

### Requirement: Login
The system SHALL authenticate a user by email and password and create a session.

#### Scenario: Valid credentials
- **WHEN** a user logs in with a correct email and password
- **THEN** a session is created and the user is taken to the study page

#### Scenario: Invalid credentials
- **WHEN** the email is unknown or the password does not match
- **THEN** login is refused with the same generic message in both cases

### Requirement: Logout
The system SHALL end the current session on logout.

#### Scenario: Logout
- **WHEN** a signed-in user logs out
- **THEN** the session is deleted, the cookie is cleared, and the old token no longer grants access

## REMOVED Requirements

### Requirement: Current user
**Reason**: It describes an endpoint guarded by access tokens. "Signed-in user" replaces it.
**Migration**: None.

### Requirement: Refresh token rotation and reuse detection
**Reason**: There are no access or refresh tokens. A single server-checked session can be ended immediately and has no rotation races between tabs.
**Migration**: None. Existing sessions are discarded with the old database; users log in again.

### Requirement: BFF-mediated session handling
**Reason**: There is no second server to mediate. The app reads the session cookie directly.
**Migration**: None.
