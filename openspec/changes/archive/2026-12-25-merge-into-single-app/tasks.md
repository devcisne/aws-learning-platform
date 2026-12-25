# Tasks

Each group is delegated separately and reviewed before the next one starts. Domain tests are written before the code they cover. "Gate" means `pnpm check` passes and the diff was reviewed against the engineering conventions in `openspec/config.yaml`.

## 1. App skeleton

- [x] 1.1 On branch `merge-into-single-app`, move `apps/web` to the repo root with `git mv`, pin Node 24, upgrade to Next 16.5, and make the root `package.json` self-contained while `apps/api` still builds for comparison; verify `pnpm build`, `pnpm lint` and `pnpm test` pass at the root
- [x] 1.2 Add Drizzle, `better-sqlite3` and `server-only`, the `src/server` layout and the import restriction; verify that a browser component importing `src/server/db` fails the build and that lint rejects a page importing it
- [x] 1.3 Add `pnpm check` and the Prettier and ESLint setup from design §12, format the moved code in its own commit, and fix the remaining findings; verify it passes with zero warnings and fails on an `any`, an unhandled promise and a misformatted file
- [x] 1.4 Gate for group 1

## 2. Content

- [x] 2.1 Move `apps/api/content` to `content/`, move topics and lessons from the seed file to `structure.json` and Markdown files, and add option ids `a`-`e` to the 4 questions; verify a test shows the same 4 domains, 3 topics and 3 lessons as the seed file
- [x] 2.2 Port the question-bank tools and their tests; verify `pnpm content:validate`, `content:check` and `content:hashes` give the same results as before and `sources.lock.json` is unchanged
- [x] 2.3 Write failing tests for option ids, unique topic slugs and structure references, then add the rules; verify they pass
- [x] 2.4 Load and validate the catalog in `instrumentation.ts`; verify `pnpm start` exits with the question key and rule when a question is broken, and starts when a question is only stale
- [x] 2.5 Update STYLE.md and `/content:derive-questions` for the new paths, option ids and removed seeding; verify every command and path they mention exists
- [x] 2.6 Gate for group 2: `pnpm check`, `pnpm content:validate`, `pnpm content:check`

## 3. Database

- [x] 3.1 Define the 4 tables, the initial migration and `pnpm db:migrate`; verify it creates an empty database, is safe to run twice, and enforces the unique and foreign keys in a test
- [x] 3.2 Gate for group 3: `pnpm check`, and `pnpm db:migrate` on a new file

## 4. Auth

- [x] 4.1 Write failing tests for registration, login, logout, session expiry, unknown tokens, several concurrent requests with one session, and `ALLOW_SIGNUP` enforcement; implement `src/server/auth` and verify they pass
- [x] 4.2 Add the account command (create, or reset a password and end sessions); verify by test, and that the password is neither echoed nor accepted as an argument
- [x] 4.3 Rewire the login, registration and logout UI to Server Actions with React Hook Form and a shared Zod schema, require a session on every other page, and remove the old login route handlers (the auth context and token code go with their last users in groups 5 and 6); verify signed-out visits to each page redirect to login
- [x] 4.4 Gate for group 4

## 5. Quiz

- [x] 5.1 Port the quota, selection, start, read, answer, finish, expiry and result test cases to the new function signatures, add failing tests for snapshots, stable shuffling and no leaked answers, then implement `src/server/quiz`; verify all pass
- [x] 5.2 Test that an answer and a finish for the same attempt cannot both succeed out of order, and that another user's attempt looks nonexistent; verify they pass
- [x] 5.3 Add the quiz Server Actions and rewire `/quiz/start` and `/quiz/attempt/[attemptId]`, porting the countdown, session-hook and summary tests; verify they pass and the quiz code no longer uses TanStack Query (the progress screens use it until group 6)
- [x] 5.4 Add the test that calls every exported action without a session; verify it fails when a check is removed
- [x] 5.5 Gate for group 5

## 6. Progress and recommendations

- [x] 6.1 Port the progress and recommendation tests, add failing tests for the inclusive `to` date, invalid filters and removed topics, then implement `src/server/progress`; verify they pass
- [x] 6.2 Rewire `/study` and `/progress` to server rendering with loading, empty and error states, and remove the remaining auth context and token code; verify an error in the progress panel leaves the rest of `/study` visible, and that a signed-out visit to a study page gets a real redirect rather than the loading screen first
- [x] 6.3 Gate for group 6

## 7. Remove the old stack

- [x] 7.1 Delete `apps/`, `packages/`, Turborepo and unused dependencies; verify a clean install, `pnpm build`, `pnpm lint` and `pnpm test` pass and a search finds no reference to the removed packages or port 4000
- [x] 7.2 Write a README with setup, commands and settings, and update `.env.example`; verify by following it from a fresh clone to a logged-in session
- [x] 7.3 Update AGENTS.md and `openspec/config.yaml` to describe the result instead of the migration; verify the listed commands run
- [x] 7.4 Gate for group 7 from a clean install

## 8. Acceptance

- [x] 8.0 Independent review of the complete branch for correctness, security, duplication, needless complexity and convention breaches; verify every finding is fixed or listed for the owner with a reason
- [x] 8.1 Compare every scenario in `openspec/specs` and this change with a test or a recorded manual check; verify none is uncovered
- [x] 8.2 Owner run-through of the production build in a real browser, accepted on 2026-12-25: login and a completed mixed quiz are confirmed by the trial database. Not exercised in a browser: an exam, its reload and its expiry. These are covered by unit and component tests and move to the browser tests of the CI change
- [x] 8.3 Run `pnpm audit --prod` and `openspec validate --all --strict`; verify no critical or high advisories and no validation errors

## Workflow follow-up

- The owner tries the app and approves the merge to `main`.
- Update the Purpose text of the `auth`, `study-content` and `question-bank` specs, which still describe tokens, seeding and reseeding, then archive this change.
- The old database file is already deleted, with the owner's approval.
- Next changes: CI and browser tests (including an exam with a reload and an exam that expires), content, deployment (including login throttling).
