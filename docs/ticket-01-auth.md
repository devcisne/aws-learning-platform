# Ticket 01 — Auth Foundation (Detailed Execution Record)

## Objective
Implement a production-like authentication slice in `apps/api` with JWT auth, user schema cleanup, migrations, env setup, and verification.

## Full implementation checklist

1. **Auth dependencies/config**
   - Add JWT + bcrypt deps
   - Add `JWT_SECRET` + token expiry config

2. **Environment setup**
   - Create `apps/api/.env.local`
   - Include DB path + auth vars

3. **SQLite filesystem setup**
   - Create `apps/api/data/` directory
   - Ensure DB path works for app + TypeORM CLI

4. **User schema cleanup (DB)**
   - Update `UserEntity` (remove instructor-specific fields)
   - Restrict role enum to MVP values
   - Generate and apply migration safely

5. **Auth module implementation**
   - `POST /auth/register`
   - `POST /auth/login`
   - `GET /auth/me`
   - Password hashing + credential validation
   - JWT guard + current-user decorator

6. **Validation & error handling**
   - DTO validation
   - 409 on duplicate email
   - 401 on invalid login / invalid token

7. **Verification**
   - Run migrations
   - Confirm SQLite file is created
   - Build passes
   - Test flow with real requests

---

## Implementation notes (actual decisions)

- JWT expiry configured with seconds (`JWT_EXPIRES_IN_SECONDS`) to keep typing straightforward.
- SQLite path normalized to `data/database.sqlite` from within `apps/api`.
- Migration was generated via TypeORM CLI and applied.
- `UserEntity` role narrowed to `student | admin`; instructor-specific fields removed.

## Evidence checklist

- [x] API builds successfully
- [x] Migration runs successfully
- [x] SQLite file created at `apps/api/data/database.sqlite`
- [x] Register returns token + user
- [x] `/auth/me` returns authenticated user with Bearer token

## Follow-ups for Ticket 2 handoff

- Keep auth module stable; avoid role model changes until domain model settles.
- Add DTOs into shared package only when web starts consuming typed API client.

---

## Retroactive Addendum — Frontend Auth + Session Hardening Plan

### Why this addendum exists

Backend auth endpoints were completed in Ticket 01, but frontend auth flow was not implemented at the same time.
As a result, downstream features (e.g., quiz start) currently require temporary manual token handling.

This addendum defines the **proper production-oriented auth architecture** before continuing implementation:
- short-lived access token,
- refresh token in secure HttpOnly cookie,
- refresh rotation + revocation,
- Next BFF-mediated auth flow.

### Updated objective (Ticket 01 extension)

Deliver a secure end-to-end auth flow for web users so they can register/login/logout and use protected app flows (including quiz start) without manual token copy/paste.

---

### Full implementation checklist (extension)

1. **Backend refresh/session foundation**
   - Add refresh token issuance semantics on login/register
   - Add `POST /auth/refresh`
   - Add `POST /auth/logout`
   - Add refresh token rotation + revocation persistence (DB-backed)

2. **Token/cookie policy hardening**
   - Access token remains short-lived
   - Refresh token delivered as cookie with:
     - `HttpOnly`
     - `Secure` (env-aware for local dev)
     - `SameSite=Lax` (or stricter where possible)
     - explicit `Path` + `Max-Age`
   - Keep strict JWT validation controls on backend

3. **Next BFF auth layer**
   - Add web auth route handlers:
     - `/api/auth/register`
     - `/api/auth/login`
     - `/api/auth/refresh`
     - `/api/auth/logout`
     - `/api/auth/me`
   - Route handlers set/clear cookies server-side and proxy to Nest
   - Existing protected BFF routes use server-side auth context

4. **Frontend auth pages/UX (MVP UI, secure auth)**
   - Update landing page with auth CTAs
   - Add `/auth/login` page
   - Add `/auth/register` page
   - Add authenticated nav affordance + logout action

5. **Access token lifecycle in web app**
   - Keep access token in memory only (client runtime)
   - Add refresh-and-retry-once behavior for protected calls
   - Remove manual JWT input from quiz start flow

6. **Verification**
   - UI flow: register -> login -> protected page access
   - refresh flow works after access token expiration
   - logout clears session + blocks protected calls
   - quiz start works without token paste
   - build checks pass for `apps/api` and `apps/web`

### Extension completion status (current)

- [x] Backend refresh/session foundation
- [x] Token/cookie policy hardening
- [x] Next BFF auth layer
- [x] Frontend auth pages/UX (MVP)
- [x] Access token lifecycle in web app (in-memory + refresh/retry-once)
- [x] Verification (build + manual flow checks)

---

### Incremental execution batches (mandatory review gate)

1. **Batch A — Backend refresh foundation**
   - Refresh token persistence model + migration
   - `POST /auth/refresh`, `POST /auth/logout`
   - Rotation + revocation behavior
   - **Stop for review**

2. **Batch B — Next BFF auth routes + cookie wiring**
   - Implement auth BFF route handlers
   - Cookie set/clear and proxy behavior
   - Integrate protected BFF route auth context
   - **Stop for review**

3. **Batch C — Frontend auth pages + session wiring**
   - Landing/login/register/logout UX
   - In-memory access token flow
   - Remove manual token input from quiz start UI
   - **Stop for review**

4. **Batch D — Refresh/retry integration hardening**
   - Guarded request helper with refresh + single retry
   - Protected route behavior validation
   - **Stop for review**

5. **Batch E — Final verification + docs sync**
   - Build verification (`apps/api`, `apps/web`)
   - Manual E2E checks
   - Update evidence/checklists in this ticket doc
   - **Final sign-off**

### Batch completion record

- [x] **Batch A — Backend refresh foundation**
  - Refresh session persistence, rotation, revocation, and logout path implemented.
- [x] **Batch B — Next BFF auth routes + cookie wiring**
  - `/api/auth/login|register|refresh|logout|me` implemented with secure cookie handling.
- [x] **Batch C — Frontend auth pages + session wiring**
  - Added `/auth/login` and `/auth/register`, global auth provider, auth CTAs, logout action.
  - Quiz start now session-driven (no manual token input/paste flow).
- [x] **Batch D — Refresh/retry integration hardening**
  - Added centralized auth-aware request helper (`auth-http.ts`) with in-flight refresh lock and single retry policy.
  - Integrated into protected quiz start call path.
- [x] **Batch E — Final verification + docs sync**
  - Build and manual verification completed; documentation updated in this section.

### Verification evidence (extension)

- [x] `packages/types` build passed
- [x] `apps/api` build passed
- [x] `apps/web` build passed
- [x] Manual auth flow verified: register → login → protected access
- [x] Manual refresh behavior verified under active session usage
- [x] Manual logout behavior verified (session cleared + protected path denied)
- [x] Quiz start verified without manual token paste

### Notes / implementation highlights

- Shared auth DTO contracts were consolidated in `@aws-learning-platform/types` and applied end-to-end (API + web BFF).
- `/auth/me` now has explicit shared response typing across Nest controller and BFF handler.
- Client auth state is memory-first (access token), with refresh cookie bootstrap handled via BFF.
- Protected client requests now use centralized `authedFetch` with refresh lock to avoid concurrent refresh storms.

---

### Non-goals for this extension

- UI visual polish beyond MVP usability
- Full enterprise SSO/OIDC provider integration
- Broad unrelated refactors (e.g., quiz start quality refactor TODO)

