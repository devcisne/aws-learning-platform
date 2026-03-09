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
