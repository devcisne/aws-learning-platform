# Proposal

## Why

The question bank holds 4 hand-written questions with no link to the AWS documentation they rely on, so there is no way to tell whether an answer is still correct after AWS changes a service. Before growing the bank to ~150 questions (a follow-up change), the project needs a repeatable way to ground questions in current official documentation and to detect when that documentation changes.

## What Changes

- **Exam blueprint**: a committed `blueprint.json` derived from the official DVA-C02 exam guide (domains, weights, task statements), with the guide's URL and content hash. Domains and their weights are seeded from it, so all four exam domains exist (today only two are seeded).
- **Source manifest and fetcher**: a committed `sources.json` listing the AWS documentation pages (their Markdown `.md` URLs) that questions may draw from. A `content:fetch` command downloads them politely: identifiable User-Agent, at most one request per second, conditional requests with `ETag`, and it refuses URLs that `robots.txt` disallows. It caches the text locally (git-ignored) and records per-section content hashes in a committed `sources.lock.json`.
- **Question provenance**: question seeds move from the TypeScript seed file to JSON under `apps/api/content/dva-c02/questions/`. Each question carries a stable `key`, its exam task statement, and one or more source citations (source, section anchor, and the section hash it was written against). The 4 existing questions are migrated with real citations.
- **Validation**: an automated test fails when a question breaks the exam format (single: 4 options/exactly 1 correct; multi: 5 options/at least 2 correct), duplicates a key, or references an unknown topic, task statement, source, or section.
- **Freshness check**: a `content:check` command lists every question whose cited section changed or disappeared since it was written, and exits non-zero if any are stale.
- **Safe reseeding**: the seeder upserts questions by `key`, updating content in place so question and option IDs (and attempt history) are preserved. It retires questions removed from the seed instead of deleting them, and marks stale questions `needsReview` with a reason while keeping them active.
- **Derivation workflow**: a project slash command for Claude Code that writes or refreshes questions from cached sources in the exam's scenario style, cites them, and runs validation. A style guide documents the exam question style.

Out of scope:
- Writing the ~150 new questions and their topics/lessons (the follow-up change, which uses this pipeline).
- Any automated LLM calls (generation runs in Claude Code on the user's subscription, not the API).
- An internal UI for review flags or freshness (roadmap "content freshness" page); flags live in the DB and the CLI report for now.
- Lessons provenance (lessons keep their current seeding).

## Capabilities

### New Capabilities
- `question-bank`: How exam questions are sourced, validated, seeded, and kept current: exam blueprint, documentation source manifest and fetching, question provenance and format validation, freshness checks, and safe reseeding with review flags.

### Modified Capabilities
<!-- None: quiz behavior is unchanged; questions flagged for review stay active. -->

## Impact

- **DB / migrations**: `questions` gains `seedKey` (unique, nullable), `taskStatement`, `sourceRefs` (JSON), `needsReview` (default false), and `reviewReason`. One migration. Existing rows are backfilled by the seeder by matching their prompt.
- **API (`apps/api`)**: new `src/question-bank/` modules (manifest/blueprint types, Markdown sectioning and hashing, fetcher, freshness, validation, seeder) and `content:fetch`, `content:check`, `content:validate` package scripts; `seeds/dva-c02.seed.ts` reads domains from the blueprint and questions from JSON. No HTTP API or contract changes.
- **Repo content**: new `apps/api/content/dva-c02/` (blueprint, sources, lock file, questions, style guide); `.gitignore` adds the local source cache.
- **Tooling**: new `.claude/commands/content/derive-questions.md`. No new npm dependencies.
- **Web**: none.
