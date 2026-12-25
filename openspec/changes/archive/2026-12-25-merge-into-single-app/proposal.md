# Proposal

## Why

The product is one small app split across two servers (Next.js and NestJS), three shared packages and a build orchestrator. That split was useful for learning those tools, but it now costs more than it returns: a single quiz answer crosses five layers, roughly 1,000 lines exist mainly to bridge the two servers, login needs JWTs plus rotating refresh tokens, and questions authored in Git must be synchronized into a second copy in the database. Doing this before writing ~150 questions and before the first deployment avoids building both on a structure we intend to replace.

## What Changes

- **BREAKING: one Next.js app at the repo root.** `apps/api` (NestJS), `apps/web`, `packages/*` and Turborepo are removed. Pages call server-side domain code directly, and changes go through Server Actions. There is no public HTTP API.
- **BREAKING: session login.** JWTs and refresh-token rotation are replaced by one opaque session cookie backed by a `sessions` table.
- **Private by default.** Every page except login and registration requires a session. Registration is off unless a setting enables it; a command creates accounts and resets passwords.
- **BREAKING: content is read from Git, not the database.** Exam structure, lessons and questions are files. The content tables, the seeder and the review flags stored in the database are removed. Validation and freshness checks stay.
- **BREAKING: new database with 4 tables** (users, sessions, attempts, attempt questions) instead of 13. Existing local data is discarded, as agreed.
- **Attempts keep their own copy of each question**, so editing or removing a question never changes past results.
- **Options are shuffled once per attempt** and stay in that order. Each option gets a permanent id in the content files.
- **Topic and domain URLs use slugs** instead of database ids.
- **Fix:** filtering progress up to a date now includes that whole day. Today it excludes it.
- **Fix:** production start script, the rewrite to `localhost:4000`, and the JWT fallback secret disappear with the code that contained them.
- **Quality gate:** `pnpm check` enforces formatting, lint with zero warnings, types, tests and build. Today 145 files fail the format check and lint reports 71 warnings.
- **Upgrade** to Next.js 16 and Node.js 24, clearing the known Next.js security advisories.

Out of scope:
- CI and browser tests (next change), deployment, new questions or topics, and rendering lesson Markdown (content change).
- Opening the app to the public. Email verification, password reset by email, rate limiting and an admin page are not built here.
- Any redesign of the UI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth`: session cookie replaces access and refresh tokens; registration becomes a setting; all study and quiz pages require a session; account command added.
- `study-content`: content comes from files, is addressed by slug, and has no HTTP endpoints.
- `question-bank`: permanent option ids and catalog validation at startup added; seeding and database review flags removed.
- `quiz-attempts`: question snapshots and per-attempt option order added; operations are no longer HTTP endpoints.
- `exam-simulation`: outcomes no longer expressed as HTTP responses; timing and scoring rules unchanged.
- `progress-analytics`: inclusive date filter defined precisely; data is rendered on the server.
- `recommendations`: topics are addressed by slug; scoring unchanged.

## Impact

- **DB / migrations**: new schema with one initial migration. The old database file and all TypeORM migrations are deleted.
- **API routes**: every NestJS endpoint and every `apps/web/src/app/api/**` route handler is removed.
- **Contracts**: `packages/types` is removed. Types live next to the server code that owns them.
- **Web UI**: same screens and styling. Client-side auth state and data fetching are removed.
- **Dependencies**: NestJS, TypeORM, `sqlite3`, class-validator/transformer, Turborepo, TanStack Query, Headless UI and Motion are removed. React Hook Form and Zod stay. Drizzle, `better-sqlite3` and `server-only` are added.
- **Tooling**: `content:*` commands keep their names and run from the root. `/content:derive-questions` is updated for the new paths and option ids.
