# Design

## Context

See proposal.md for motivation. Facts that shape the approach:

- The valuable logic is already isolated: domain quotas, scoring, exam expiry, result building, recommendation scoring, and the question-bank tools. Most of what is being removed only connects the two servers or copies content.
- The app runs as one Node.js process on one small server. The main user is the owner, and it stays private for now.
- The stack was tried in a throwaway project on Node 24: Next 16.5.3 built, a page read SQLite through Drizzle, a Server Action wrote a row and set an HttpOnly cookie, content was read from a file at runtime, a cross-site call to the action was rejected, and `npm audit` reported no vulnerabilities.

## Goals / Non-Goals

**Goals:**
- One process, one package, one place for each rule.
- Domain logic that is testable without a browser or Next.js.
- Going public later requires additions, not a redesign.

**Non-Goals:**
- Running several app instances. SQLite and in-memory content assume one server.
- Database portability as a feature. Moving to Postgres should be contained, not free.

## Decisions

### 1. Layout: one package, with server code behind a boundary

    content/dva-c02/        blueprint, structure, lessons/*.md, questions/*.json, sources + lock, STYLE.md
    src/app/                routes, thin pages, Server Actions
    src/components/         UI
    src/server/content/     loads and validates the catalog
    src/server/quiz/        selection, attempts, scoring, expiry, results
    src/server/progress/    progress and recommendations
    src/server/auth/        passwords, sessions, requireUser
    src/server/db/          schema, connection, migrations
    src/content-tools/      fetch, sections, freshness, CLI
    scripts/                account command

`src/server/**` modules used by pages import `server-only`, so importing them from browser code fails the build. ESLint restricts `src/server/db` imports to `src/server/**`.

*Rejected:* keeping the monorepo with fewer packages. With one deployable app there is nothing to share.

### 2. Pages read directly; Server Actions write
Server Components call domain functions. Mutations are Server Actions that do three things: check the session, validate input with Zod, call a domain function. Expected failures return `{ ok: false, code, message }`, because Next.js hides thrown error messages in production. Unexpected errors still throw.

A Server Action is a public endpoint even though it looks like a function call, so every action calls `requireUser()` itself. Next.js rejects calls whose Origin does not match the host.

*Rejected:* route handlers with a client fetch layer. That is an API contract with one consumer, which is the cost being removed. If a mobile client appears, handlers can wrap the same domain functions.

### 3. Domain functions take their dependencies as arguments
`startAttempt({ db, catalog, now, random }, userId, input)`. Tests pass an in-memory database, a small catalog, a fixed clock and a seeded random source. This replaces NestJS dependency injection with plain parameters. Functions throw typed errors (`invalid`, `not_found`, `conflict`), which actions translate.

### 4. Four tables

| Table | Contents |
| --- | --- |
| `users` | id, email (unique, lowercase), name, passwordHash, createdAt |
| `sessions` | tokenHash (primary key), userId, expiresAt, createdAt |
| `attempts` | id, userId, mode, topicSlug, status, totalQuestions, startedAt, finishedAt, timeLimitSeconds, expiresAt, finishReason |
| `attempt_questions` | (attemptId, position) primary key, unique (attemptId, questionKey), topicSlug, domainSlug, snapshot JSON, selectedOptionIds JSON, isCorrect, answeredAt |

- An answer is columns on `attempt_questions`, because there is at most one per question. That removes two tables and the possibility of an answer to a question outside the attempt.
- `snapshot` stores options in their shuffled order, including correctness and explanation, plus topic and domain titles and the domain's `sortOrder`, so results are ordered without reading the current catalog. A single mapping function removes correctness and explanation before anything in progress reaches the browser; a test asserts on its output.
- Timestamps are integer milliseconds. This fixes the date filter bug, which came from comparing differently formatted date strings.
- Indexes: `attempts (userId, status)`, `sessions (userId)`.

*Rejected:* one JSON document per attempt. Every answer would rewrite the whole document, and per-topic queries would be harder if data grows.
*Rejected:* storing only question keys and reading current content. History would change whenever a question is edited.

### 5. Drizzle with better-sqlite3
The schema is plain TypeScript, and migrations are reviewable SQL files. TypeORM depends on decorator metadata, which fits poorly with Next.js bundling. `better-sqlite3` is synchronous, so "check status, then store answer" runs inside one transaction with nothing interleaved. WAL mode and foreign keys are enabled. Migrations run through an explicit `pnpm db:migrate`, not at startup.

Domain functions that touch the database are `async` even though the driver is not, so callers would not change with a Postgres driver. The query functions and transactions inside `src/server` would.

*Rejected:* Node's built-in SQLite, to avoid depending on newer driver support in Drizzle. *Rejected:* Postgres now, because it adds a server to run and pay for with no benefit for one user.

### 6. Opaque sessions
A 32-byte random token goes in the cookie; its SHA-256 hash is stored. Every request looks the session up, which is a primary-key read in the same process. Sessions last 30 days from login and are not extended, because Server Components cannot set cookies. Expired rows for a user are deleted when that user logs in. Passwords keep using `bcryptjs`.

*Rejected:* signed JWT cookies, which cannot be ended early without a lookup, the very thing they avoid. *Rejected:* an auth library: login by email and password is small here, and a library brings its own schema. Revisit if social login or email flows are needed.

### 7. Content is loaded once and validated at startup
`instrumentation.ts` loads the catalog, runs the existing validation rules plus the new structure and option-id rules, and exits on errors. The catalog is kept in memory. Files are read from the project directory at runtime, so a deployment must ship `content/`.

Lessons move from TypeScript strings to Markdown files with a small `structure.json` for topics and their order. Rendering stays as it is until the content change.

Option ids are short letters (`a`-`e`) assigned once. Letters carry no meaning, and the shuffled display order hides authoring order. Editing an option's wording keeps its id; replacing it with a different idea requires a new id, which STYLE.md will state.

### 8. Progress and recommendations are computed in TypeScript
Load the user's completed attempts and their questions, then aggregate with pure functions. Formulas are unchanged. At this size it is simpler to test than SQL aggregation and avoids database-specific expressions. If one user ever has tens of thousands of answers, the functions can move to SQL behind the same signature.

Domain and topic titles come from the current catalog. Topics that no longer exist are not recommended; past performance in a removed domain uses the title from the snapshot.

### 9. Less client state
The attempt page receives its initial state from the server. The session hook keeps only the current question, unsaved selections and the countdown, and calls actions with React transitions. The auth context and token refresh are no longer needed.

React Hook Form + Zod stays the standard for forms. The quiz start form keeps its hook, and login and registration, which use hand-written `useState` today, move to it. Each form shares one Zod schema with its Server Action.

**Convention change:** TanStack Query was the approved tool for server state. It is removed because nothing in the browser fetches data anymore. It remains the required choice if that changes.

### 10. Prepared for public use, and what is deliberately missing
Prepared: every attempt has an owner checked on the server, registration is a setting, access rules live in one function, and data access is confined to `src/server`.

Missing on purpose: email verification, password reset by email, rate limiting. A private app on the internet still exposes its login form, so **login throttling must be decided in the deployment change**, before the first deployment.

### 11. Versions
Node 24 (LTS, pinned in `.nvmrc` and `engines`), Next 16.5, React 19, TypeScript 5.9, Vitest 3, ESLint 9. TypeScript 7 and Vitest 5 exist but are left alone to keep unrelated upgrades out of this change.

*Rejected:* patching Next 15 (15.5.31). It is the smaller upgrade, but the files it affects are being rewritten anyway.

### 12. Conventions are enforced, not just written down
Today they are not: the Prettier setting (2 spaces, 80 columns) contradicts the code (4 spaces), so 145 files fail the format check, and 69 of 71 lint warnings come from the plain `no-unused-vars` rule misreading TypeScript. Real problems are easy to miss in that noise.

`pnpm check` becomes the single gate: Prettier check, ESLint with zero warnings, type check, tests, build. Prettier is set to match the existing style (4 spaces, 120 columns). ESLint uses the type-aware TypeScript rules, including no `any`, no unhandled promises, no unused code, and explicit return types on exports, plus the Next.js, React Hooks and accessibility rules.

Tools cannot judge naming, duplication or needless complexity. The orchestrator reviews each group for those against the conventions in `openspec/config.yaml`, and an independent reviewer with no knowledge of how the code was written reviews the complete branch before the owner sees it.

*Rejected:* adding the gate in the CI change. The code is rewritten here, so this is the cheapest moment to hold it to the standard. CI will run the same command.

## Risks / Trade-offs

- [Behavior changes unnoticed during the rewrite] → The specs are the checklist. Existing test cases are ported by name before the code they cover is written, and tasks.md ends with a spec-by-spec comparison.
- [A forgotten session check exposes an action] → All actions live in `actions.ts` files, and a test enumerates their exports and calls each one without a session.
- [Correct answers leak to the browser through the snapshot] → One mapping function, tested for both exam and non-exam modes.
- [`better-sqlite3` is a native module] → It installed and ran on macOS with Node 24. Linux on the target server is checked in the deployment change.
- [Large diff] → It lands on a branch in reviewed groups. `main` keeps working until the merge.
- [No HTTP API] → Accepted. Domain functions do not depend on Next.js, so an API can be added on top.

## Migration Plan

1. Work on branch `merge-into-single-app`, built next to the old code so both can be compared, and delete the old code last.
2. The new database is `data/app.sqlite`. No data is migrated.
3. The owner tries the app before the merge to `main`.
4. After approval, delete the old database file, which Git ignores and therefore does not remove.
5. **Rollback:** before the merge, abandon the branch. After it, revert the merge commit; the old app then needs `db:run` and `db:seed` to recreate its database.
