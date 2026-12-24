# Tasks

## 1. Content model and sectioning

- [x] 1.1 Add `apps/api/src/question-bank/types.ts` (blueprint, source, lock, question seed shapes) and `load-content.ts` that reads `apps/api/content/dva-c02/*`; add `apps/api/content/.cache/` to `.gitignore`; verify `pnpm --dir apps/api exec tsc --noEmit -p tsconfig.json` passes
- [x] 1.2 Write failing tests for `sectionize` / `hashSection` (splits at `<a name>` anchors, heading-slug fallback, `_intro` preamble, normalization ignores trailing whitespace and blank-line runs, editing one section changes only its hash); implement in `question-bank/sections.ts` and verify the tests pass

## 2. Exam blueprint

- [x] 2.1 Download the official DVA-C02 exam guide PDF, read it, and write `content/dva-c02/blueprint.json` (domains, weights, task statements, guide URL and SHA-256); confirm the weights against the guide and verify the file loads through `load-content.ts`
- [x] 2.2 Write failing tests that `seedDvaC02Structure` creates all blueprint domains with their weights and order and updates a changed weight in place; implement (design §9) and verify the tests pass

## 3. Sources and fetcher

- [x] 3.1 Write failing tests for the fetcher with an injected `fetch` and sleep (User-Agent sent, ≥1000 ms between requests, `If-None-Match` with stored ETag, 304 keeps the entry, `robots.txt` disallow skips the URL, non-2xx keeps the previous entry, reports the failure, and exits non-zero after the rest, exam guide hash mismatch reported); implement `question-bank/fetch-sources.ts` and verify the tests pass
- [x] 3.2 Add `content:fetch` and `content:hashes <sourceId>` scripts (`src/question-bank/cli.ts`); create `sources.json` with the pages backing the 4 existing questions; run `content:fetch` against AWS and verify `sources.lock.json` is written with per-section hashes and the cache stays untracked (`git status`)

## 4. Question provenance and validation

- [x] 4.1 Write failing unit tests for `validateBank` covering each rule (format per type, duplicate key, unknown topic, task statement, source or anchor, missing citation, empty prompt/explanation/tags); implement `question-bank/validate.ts` and verify the tests pass
- [x] 4.2 Move the 4 existing questions into `content/dva-c02/questions/*.json` with keys, task statements, and citations taken from `content:hashes`; add `content.spec.ts` asserting the committed bank validates and a `content:validate` script; verify both pass

## 5. Freshness

- [x] 5.1 Write failing tests for `findStaleQuestions` (changed hash, removed anchor, all current); implement it and the `content:check` script (lists `key  source#anchor  (changed|removed)`, exit 1 when stale); verify the tests pass and `content:check` exits 0 on the committed content

## 6. Database and seeder

- [x] 6.1 Write the migration adding `seedKey` (unique), `taskStatement`, `sourceRefs`, `needsReview`, `reviewReason` to `questions` and the entity fields; verify `db:run`, `db:revert`, `db:run` on a copy of the local DB
- [x] 6.2 Write failing seeder tests on the in-memory harness: first seed inserts, a second seed changes nothing, an edited explanation and option text update the same rows (an existing attempt answer still resolves its option), a removed question becomes inactive, legacy keyless rows are matched by topic and prompt, an option-count change throws and leaves the DB unchanged, a stale citation sets `needsReview` with a reason while the question stays active, and a refreshed citation clears it; implement `question-bank/seed-question-bank.ts` and verify the tests pass
- [x] 6.3 Wire `run-seed.ts` to the blueprint and JSON bank, removing the inline question data from `dva-c02.seed.ts`; run `db:seed` on a copy of the local DB, then on the real one, and verify the 4 questions keep their IDs, gain keys, and four domains exist

## 7. Derivation workflow

- [x] 7.1 Write `content/dva-c02/STYLE.md` (exam item types and writing rules) and `.claude/commands/content/derive-questions.md` (design §8); verify by following the command to refresh one existing question's citations end to end, with `content:validate` and `content:check` passing afterwards

## 8. Verification

- [x] 8.1 Simulate a docs change by editing one section hash in `sources.lock.json`: confirm `content:check` reports the citing question and exits 1, and `db:seed` sets `needsReview` while the question still appears in a started quiz; restore the lock and confirm the flag clears
- [x] 8.2 Verify `pnpm --dir apps/api test -- --run`, `pnpm --dir apps/api build`, and `pnpm --dir apps/api lint` (no errors) pass, and `openspec validate add-question-bank-pipeline --strict` passes

## Workflow follow-up

- Archive this change, then propose the follow-up change that writes ~150 questions (with new topics and lessons) through `/content:derive-questions`.
