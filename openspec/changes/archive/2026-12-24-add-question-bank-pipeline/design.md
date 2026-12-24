# Design

## Context

See proposal.md (Why) and `specs/question-bank/spec.md` for required behavior. Current state that shapes the approach:

- `apps/api/src/seeds/dva-c02.seed.ts` holds structure (2 domains, 3 topics, 3 lessons) and 4 questions in TypeScript. It is insert-only: questions are matched by `(topicId, prompt)` and options by `sortOrder`, so edits never reach an existing DB, and editing a prompt creates a duplicate. The seed runs through `pnpm --dir apps/api db:seed` (ts-node).
- `quiz_attempt_answer_options` references `question_options` with `ON DELETE CASCADE`. Deleting or replacing an option silently erases attempt history, so options must be updated in place.
- AWS docs serve every page as Markdown when `.md` is appended to the URL (`text/markdown`, with `ETag` and `Last-Modified`). Pages mark sections with `<a name="…"></a>` anchors under `#` headings. Each guide publishes an `llms.txt` index. `robots.txt` allows `/` and only disallows old versioned API references. The exam guide is a public PDF.
- The user is on the Claude Pro plan and does not want per-token billing, so question generation happens in Claude Code, not through the Claude API.
- The API test harness (in-memory SQLite, `src/test-utils`) from the timed-exam change is available for seeder tests.

## Goals / Non-Goals

**Goals:**
- Deterministic, offline-testable pipeline steps. Only `content:fetch` touches the network.
- Changes in AWS docs show up as a reviewable git diff (the lock file) and a list of affected questions.
- Reseeding never loses attempt history.

**Non-Goals:**
- Automated question generation, scheduling (cron/CI jobs), or a UI for review flags.
- Parsing the exam guide PDF in code. The blueprint is curated once by reading the guide, and only its hash is tracked for changes.

## Decisions

### 1. Content lives in `apps/api/content/dva-c02/` as JSON
- `blueprint.json`: `{ examCode, guide: { url, sha256, fetchedAt }, domains: [{ slug, title, weightPercent, sortOrder, taskStatements: [{ id: "1.1", text }] }] }`
- `sources.json`: `[{ id, url, title, guide }]`, where `url` is the `.md` URL.
- `sources.lock.json`: `{ [sourceId]: { url, fetchedAt, etag, lastModified, sections: { [anchor]: sha256 } } }`
- `questions/<domain-slug>.json`: `[{ key, topicSlug, taskStatement, questionType, difficulty, prompt, explanation, tags, options: [{ content, isCorrect }], sources: [{ sourceId, anchor, sha256 }] }]`. Option `sortOrder` is the array index.
- `STYLE.md`: the question style guide.
- JSON over TypeScript modules: content is data. It diffs cleanly, the derivation command can write it without touching code, and the validation test types it at load time.
- Topics and lessons stay in the TypeScript structure file for now. The follow-up change adds the new topics.

### 2. Commit hashes, not AWS text
AWS documentation is Amazon's copyrighted content. The repository (possibly public) should not redistribute it, so full page text is cached in `apps/api/content/.cache/` (git-ignored), and only per-section SHA-256 hashes plus fetch metadata are committed in the lock file. Questions are original wording that cites sections by anchor.
- *Alternative*: commit full snapshots for nicer diffs. Rejected because it redistributes the content. The lock diff still shows which sections changed, and the local cache shows how.

### 3. Sectioning and normalization
A pure `sectionize(markdown)` splits the page at each `<a name="x"></a>` anchor, falling back to the heading slug when a heading has no anchor. It normalizes each section (strip trailing whitespace, collapse blank lines, drop the anchor tags themselves) before hashing, so cosmetic re-renders don't flag questions. The page's preamble before the first anchor becomes section `_intro`. Per-section hashing means an edit to one part of a long page only flags the questions citing that part.

### 4. Fetcher behavior
`content:fetch` (Node `fetch`, no new dependencies):
- **Identity and robots:** it sends `User-Agent: aws-learning-platform-content-check/<version> (+repo URL)`. It fetches `robots.txt` once per host and skips disallowed paths with simple prefix matching of the `User-agent: *` disallow rules, which is enough for AWS's file.
- **Pacing and change detection:** requests are spaced at least 1000 ms apart, and `If-None-Match` is sent with the stored ETag. On 304 it keeps the existing lock entry and refreshes only `fetchedAt`.
- **Failures:** on a non-2xx/304 response or a network error, it keeps the previous lock entry, records the failure, continues with the remaining sources, and exits 1 at the end.
- **Exam guide:** the PDF is fetched the same way, and only its byte hash is compared with `blueprint.guide.sha256`. A mismatch is reported as "exam guide changed — review blueprint".
- **Testability:** the fetcher is a function taking `fetch` and a sleep function, so tests run it offline.

### 5. Freshness = cited hash vs lock hash
`findStaleQuestions(questions, lock)` is pure. A question is stale when, for any citation, `lock[sourceId].sections[anchor]` is missing or differs from `citation.sha256`. `content:check` prints `key  sourceId#anchor  (changed|removed)` lines and exits 1 if any are found. `content:validate` runs the same rules as the validation test (Decision 6) for use outside vitest.

### 6. Validation as a vitest suite over the real content
`question-bank/validate.ts` exports `validateBank({ blueprint, sources, lock, questions, topicSlugs })`, which returns a list of `{ key, rule, detail }` errors. Its rules are the format checks plus reference integrity. `content.spec.ts` loads the committed files and asserts the list is empty, so the regular `pnpm test` (and any future CI) enforces the rules. Unit tests cover each rule against small fixtures.

### 7. Seeder: upsert by key inside one transaction
Migration: `questions` gains `seedKey varchar NULL UNIQUE`, `taskStatement varchar NULL`, `sourceRefs simple-json DEFAULT '[]'`, `needsReview boolean DEFAULT 0`, `reviewReason text NULL`. It is a hand-written `ALTER TABLE ADD COLUMN` plus `CREATE UNIQUE INDEX`, for the same reason as the last migration: the generator also rewrites unrelated `quiz_attempt_questions` indexes.

`seedQuestionBank(dataSource, content)` runs in a single transaction, so a refused change leaves the DB untouched:
1. **Match:** for each seed question, find a row by `seedKey`. Failing that (legacy rows), find one by `(topicId, prompt)` with `seedKey IS NULL`.
2. **Insert:** if no row is found, insert the question and its options.
3. **Update:** if a row is found and its option count differs, throw `[seed] Option count changed for <key>; use a new key`. Otherwise update the question fields and each option by `sortOrder` in place, setting `isActive = true`.
4. **Review flag:** set `needsReview` and `reviewReason` from `findStaleQuestions` against the lock.
5. **Retire:** set `isActive = false` on rows whose `seedKey` is not in the seed. Legacy rows that still have no key after step 1 are retired too, since they're no longer in the seed.

Updates only write when a value differs, so a second run changes nothing (the idempotence scenario).

### 8. Derivation workflow as a project slash command
`.claude/commands/content/derive-questions.md` (`/content:derive-questions <topic-or-task-statement> [count]`) tells Claude Code to:
1. Run `content:fetch` for the needed sources.
2. Read the cached Markdown and the blueprint task statement.
3. Write questions following `STYLE.md` and cite `sourceId#anchor` with the lock hash. A helper, `content:hashes <sourceId>`, prints the anchors and their hashes.
4. Run `content:validate` and `content:check`.

`STYLE.md` captures the exam's style from the exam guide's description of item types: scenario-based stems, one best answer or "select TWO/THREE", plausible distractors drawn from real but wrong services or settings, no "all of the above", and explanations covering why each distractor is wrong.
- *Alternative*: a standalone script calling the Claude API. Rejected (billing; the user chose Claude Code).

### 9. Domains seeded from the blueprint
`seedDvaC02Structure` takes domain slug, title, weight and order from `blueprint.json`, upserting existing domains by slug. Topics remain in the structure file and must reference a blueprint domain slug, which the validation test checks. All four exam domains therefore exist after this change, so the timed exam's weighted selection sees real weights for all of them, even before the follow-up change adds their questions.

## Risks / Trade-offs

- [AWS changes the `.md` format or anchor scheme, so every hash changes at once] → the check would flag everything, which is noisy but safe (nothing is deactivated). The normalization keeps cosmetic churn low; a sectioning-rule change gets a lock refresh and re-review.
- [Writing an anchor's hash by hand is error-prone] → `content:hashes` prints them, and validation rejects unknown anchors.
- [Prompt-match backfill fails if a legacy prompt was edited locally] → the unmatched legacy row is retired and the seed version is inserted. History stays with the retired row.
- [The `robots.txt` parser is simplistic] → it only needs to handle `User-agent: *` prefix disallows, and the manifest is small and curated.
- [The cache is local, so a fresh clone can't run `content:check` meaningfully before fetching] → `content:check` only needs the committed lock and questions. The cache is needed only to write questions.

## Migration Plan

1. Apply the migration (`db:run`). Columns are nullable or defaulted, so existing data is unaffected.
2. Run `db:seed`. The 4 existing questions get keys by prompt match and their citations are attached; the two new domains are created.
3. **Rollback:** `db:revert` drops the columns, then revert the commit. Rows created by the new seeder (the two new domains) stay but are harmless; questions keep their IDs throughout.
