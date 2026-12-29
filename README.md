# AWS Learning Platform

A private study app for the AWS Certified Developer – Associate exam (DVA-C03). It is one Next.js app with a SQLite
database; content (lessons and questions) is kept in Git.

## What it does

- **Study**: exam domains, their topics and lessons, behind a login.
- **Quizzes**: a topic quiz, a mixed quiz of random questions, and a timed exam weighted by the exam blueprint (65
  questions by default, two minutes per question). A practice quiz says whether each answer was right and shows its explanation. An exam
  reveals correctness when it ends, and an answer in an exam is stored only when you press "Save answer".
- **Layout**: the signed-in pages, apart from a running quiz or exam, have a sidebar with the main links, the domains
  and topics, and the log out button; it can be hidden, and the choice is kept in a cookie. A running practice quiz has a thin header
  instead. A running exam has a list of its questions, which can be hidden for that exam only, with the time left and
  the answered count always in view.
- **Progress**: totals, trend, accuracy per domain and recent attempts, with filters by mode and date.
- **Recommendations**: topics ranked by weak results and how long you have been away from them.
- **Accounts**: email and password. Registration is off unless you turn it on; a command creates accounts.

The content has lessons and practice questions for all 30 topics in the four exam domains (see the topic list in
[`content/dva-c03/PLAN.md`](content/dva-c03/PLAN.md)).

## Requirements

- Node.js 24 (`.nvmrc` pins the exact version; `engines` requires `>=24`).
- pnpm 10 (`packageManager` pins the version; `corepack enable` provides it).
- A C/C++ toolchain only if `better-sqlite3` has no prebuilt binary for your platform.

## Setup: from a fresh clone to logged in

```sh
pnpm install
cp .env.example .env.local
pnpm db:migrate
pnpm account:set you@example.com
pnpm dev
```

1. `pnpm install` installs the dependencies and builds `better-sqlite3`.
2. `.env.local` is ignored by Git. The defaults in `.env.example` work as they are.
3. `pnpm db:migrate` creates the database file and its tables. It is safe to run again.
4. `pnpm account:set <email>` asks for a name (new accounts only) and a password, typed twice without echo. The
   password is never an argument. Run it again for the same email to set a new password; that ends its sessions.
5. `pnpm dev` serves http://localhost:3000. Open it, log in at `/auth/login` and you land on the study page.

Production mode, after the steps above:

```sh
pnpm build
pnpm start
```

`pnpm start` serves port 3000. It refuses to start if the content files are invalid or the database is not migrated,
and it reads `content/` and the database from the directory it runs in. In production the session cookie is `Secure`,
so outside `localhost` the app needs HTTPS.

## Settings

Read from `.env.local` (or `.env`, or the environment); `.env.example` is the template. `pnpm db:migrate` and
`pnpm account:set` read the same files as `pnpm start`, so all three use the same database.

| Setting         | Default           | Meaning                                                                                          |
| --------------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| `DATABASE_PATH` | `data/app.sqlite` | SQLite file. Created by `pnpm db:migrate`, with its directory.                                   |
| `ALLOW_SIGNUP`  | `false`           | Only the exact value `true` opens `/auth/register`. `pnpm account:set` works whatever the value. |

## Commands

| Command                          | What it is for                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `pnpm dev`                       | Development server with reload.                                                                       |
| `pnpm build`                     | Production build.                                                                                     |
| `pnpm start`                     | Serve the production build on port 3000.                                                              |
| `pnpm check`                     | The gate: format check, lint, type check, tests and build. It must pass before a change is done.      |
| `pnpm format`                    | Format all files with Prettier.                                                                       |
| `pnpm format:check`              | Fail if a file is not formatted.                                                                      |
| `pnpm lint`                      | ESLint with zero warnings allowed.                                                                    |
| `pnpm typecheck`                 | Generate Next.js route types, then run `tsc --noEmit`.                                                |
| `pnpm test`                      | Run all tests once.                                                                                   |
| `pnpm test:watch`                | Run tests again on every change.                                                                      |
| `pnpm test:cov`                  | Run tests with a coverage report.                                                                     |
| `pnpm test:e2e`                  | Browser tests of the main flows, on a production build and a temporary database.                      |
| `pnpm db:generate`               | Create a migration in `drizzle/` from changes to `src/server/db/schema.ts`.                           |
| `pnpm db:migrate`                | Apply pending migrations to the database in `DATABASE_PATH`.                                          |
| `pnpm account:set <email>`       | Create an account, or set a new password for it and end its sessions.                                 |
| `pnpm content:validate`          | Check the content files against the rules in `STYLE.md`. Offline.                                     |
| `pnpm content:check`             | List questions and lessons whose AWS source pages changed, by comparing with the lock files. Offline. |
| `pnpm content:reviewed <lesson>` | Record lessons (`<topic>/<lesson>`, or `--all`) as reviewed against their current source pages.       |
| `pnpm content:fetch`             | Download the cited AWS pages into `content/.cache` and update `sources.lock.json`. Needs the network. |
| `pnpm content:hashes <sourceId>` | Print the anchors and hashes of a fetched source, for writing citations.                              |

## Browser tests and CI

`pnpm test:e2e` runs the Playwright tests in `e2e/`. Install their browser once first:

```sh
pnpm exec playwright install chromium
```

The tests build the app, serve it on port 3100 and use their own temporary database and test account, never
`data/app.sqlite`. The build replaces `.next`, so restart a locally running app afterwards. They are not part of
`pnpm check`, which stays fast and needs no browser.

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs `pnpm check` and the browser tests on
every push and on pull requests. It reports the result but does not block merges.

## Architecture

There is no HTTP API. A page is a Server Component that calls a domain function in `src/server` and renders the
result. A change (log in, start a quiz, save an answer) is a Server Action that checks the session and calls a domain
function, which validates the input with Zod (the forms use the same schemas to show errors early). Browser code
receives only plain data transfer objects, never database rows.

```
content/dva-c03/   exam structure, lessons (Markdown), questions (JSON), sources and STYLE.md
drizzle/           SQL migrations generated by drizzle-kit
scripts/           command-line tools: db-migrate, account-set
src/app/           routes, Server Actions, client hooks for the interactive screens; globals.css holds the colors
                   (one set for light, one for dark) and contrast.test.ts checks them
src/components/    shared components: app-shell/ (the sidebar and the panel frame), the action bar, the share bar,
                   form fields, and panels that load their own data
src/content-tools/ the content:* commands
src/lib/           code the browser also runs: route paths, the Server Action form hook and the code that remembers
                   the sidebar (a cookie, so the server renders it as it was left)
src/server/        domain code: content/, quiz/, progress/, auth/, db/
```

Decisions, and why:

- **One app, no API.** The browser was the only client, so an API was a contract with one consumer and a layer to keep
  in step. Domain functions do not import Next.js, so an API can be added over them later.
- **Shared modules have no server-only code.** The Zod schemas (`schemas.ts`), the DTO types and `src/lib` are
  imported by client components, so they must not import the database, the filesystem or `server-only`.
- **Content in Git.** Lessons and questions are files, validated when the server starts and kept in memory. The
  database never holds a second copy of them. The server stops on invalid content.
- **Attempts hold snapshots.** An attempt stores a copy of each question, with its options in the shuffled order,
  correct answers and explanations. Editing or removing a question later does not change past results. Correct
  answers reach the browser only through one mapping function that leaves them out while an attempt is running.
- **Opaque sessions.** The cookie holds a random token and the database holds its SHA-256 hash. A session lasts 30
  days from login. Every Server Action except login, registration and logout checks the session itself, and a test
  calls each of them without one.
- **SQLite with Drizzle and better-sqlite3.** One small server and one main user need no database server. The driver
  is synchronous, so "check the status, then store the answer" runs in one transaction. Four tables: `users`,
  `sessions`, `attempts` and `attempt_questions`.

Required behavior is in [`openspec/specs/`](openspec/specs). The architecture rules, engineering conventions and
roadmap are in [`openspec/config.yaml`](openspec/config.yaml).

## Content

Content lives in `content/dva-c03/`. `structure.json` lists domains, topics and lessons; each lesson is a Markdown file
in `lessons/<topic>/`; questions are in `questions/*.json`, each citing sections of the AWS documentation listed in
`sources.json`.

Lessons are written in Markdown (with GitHub tables), each rendered on its own page (the topic page lists
them). The page shows the lesson title as its h1, so a lesson file does not start with its title: start with text, and use `##` for headings, then `###` below
them, without skipping a level. A `#` heading is refused by `pnpm content:validate`, as is a skipped level. Raw HTML is
shown as text, not rendered. Links to other sites open in a new tab. Code blocks and tables scroll inside their own
box. The styles are in `src/app/globals.css` under `.lesson-prose`.

The writing rules, the question format and the permanent option ids are in
[`content/dva-c03/STYLE.md`](content/dva-c03/STYLE.md).

To add or change questions:

1. `pnpm content:fetch` downloads the cited AWS pages and updates `sources.lock.json`.
2. `pnpm content:hashes <sourceId>` prints the anchors and hashes to cite.
3. Edit the files, then run `pnpm content:validate`. The app refuses to start while it fails.
4. `pnpm content:check` lists questions whose cited documentation changed since they were written. Review those.

`content:check` also covers lessons. A lesson's `## Sources` list is matched to `sources.json` (a `.html` link is the
same page as the manifest's `.md`), and `lessons.lock.json` holds one fingerprint per listed page from the lesson's last
review. Any change to a page flags the lesson, whether or not it touches what the lesson says. A lesson is also reported
when its list changed, when it was never reviewed or lists nothing, and when a URL is not in the manifest or has not been
fetched. After re-reading a reported lesson against its sources, run `pnpm content:reviewed <topic>/<lesson>`;
`content:fetch` never writes `lessons.lock.json`.

The Claude Code command `/content:derive-questions` drafts questions from the documentation by following these
steps. The cache in `content/.cache` is never committed; only the section hashes in `sources.lock.json` are.

## How changes are made

Changes follow OpenSpec (the `openspec` command-line tool): a proposal with specs, design and tasks goes in
`openspec/changes/<name>/` and is approved first. It is then built one task group at a time, reviewed against the
conventions in `openspec/config.yaml`, and archived. `openspec validate --all --strict` checks the specs.

The gate is `pnpm check`: Prettier check, ESLint with zero warnings, type check, tests and build. It must pass for
every task group. `AGENTS.md` describes who does what.

## Known limits

- **One server process.** Content is held in memory and SQLite is a local file; do not run several instances.
- **No login throttling yet.** Anyone who can reach the login form can guess passwords without limit, so the app must
  not be exposed to the internet. Throttling is to be decided in the deployment change.
- **No password reset by email.** The only reset is `pnpm account:set <email>` on the server.
- **Lesson Markdown is limited.** Raw HTML in a lesson is not rendered, and there are no images, syntax highlighting
  or diagrams.
