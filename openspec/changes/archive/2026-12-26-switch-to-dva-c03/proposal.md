# Proposal

## Why

AWS retired DVA-C02 on 2026-11-30 and replaced it with DVA-C03 on 2026-12-01. The app is built around an exam nobody can take any more. This has to change before content is written.

## What Changes

- The app targets DVA-C03 only. The content folder, blueprint, exam code, names and domain weights follow the new guide: Development 30%, Security 26%, Testing and Deployment 22%, Troubleshooting and Optimization 22%.
- The blueprint records the guide's numbered skills. DVA-C03 has no "knowledge" bullets and no version number.
- The guide is watched through its Markdown pages instead of a PDF, so a change is reported per page.
- The three topics and four questions that exist are moved to the new topic list. `content/dva-c03/PLAN.md` holds the 30 approved topics.
- `STYLE.md` gains rules for lessons.
- Each lesson has its own page with previous and next links; the topic page lists them (owner's decision after reading the sample).
- One complete sample topic, "Lambda functions": several lessons of 5 to 10 minutes each and about 10 questions. The owner judges it before other topics are written.

Out of scope: the other topics, support for several exams, a change to quiz or exam behavior (still 65 questions in 130 minutes), CI.

## Capabilities

### Modified Capabilities

- `question-bank`: what the blueprint holds and how the guide is watched.
- `study-content`: the exam that is listed.

## Impact

- **Content files:** folder renamed, all JSON files touched.
- **Tooling:** `src/content-tools` reads several guide pages.
- **Domain code:** content path and schemas.
- **UI:** the topic page and a new lesson page.
- **Server Actions, database, dependencies:** no change in behavior. Attempts keep their own copy of what was asked, so old results stay readable.
