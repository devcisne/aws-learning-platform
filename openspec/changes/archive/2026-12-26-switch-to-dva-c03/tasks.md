# Tasks

## 1. Switch the exam

- [x] 1.1 Tests first: guide pages (unchanged, one changed and named, skipped, failed) and the new blueprint shape; then the schema and `content:fetch`
- [x] 1.2 Write `blueprint.json` from the official pages; verify every task and skill against them by script
- [x] 1.3 Move topics, questions and lessons to the new slugs; write `PLAN.md`; verify with `pnpm content:validate` and `content:check`
- [x] 1.4 Rename the exam in code, tests, README, AGENTS.md, STYLE.md and the content command; verify a search finds DVA-C02 only in the archive and where the history is explained
- [x] 1.5 Gate: `pnpm check`, `openspec validate --all --strict`, `pnpm content:fetch`

## 2. Sample topic: Lambda functions

- [x] 2.1 Lesson rules in `STYLE.md`
- [x] 2.2 Several lessons of 5 to 10 minutes each (owner's decision), written from fetched AWS pages; every fact checked against its source
- [x] 2.3 About 10 questions with citations; a second agent answers them without the key and argues for each wrong option
- [x] 2.4 Gate: `pnpm check`, `content:validate`, `content:check`, and the lessons and a quiz looked at in a browser
- [x] 2.6 One page per lesson (test first), checked in a browser at desktop and phone width
- [x] 2.5 The owner read the sample: depth is right, lessons may be slightly shorter, one page per lesson. Quiz difficulty not yet judged
