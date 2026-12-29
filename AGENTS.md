# AWS Learning Platform

A private study app for the AWS Certified Developer – Associate exam (DVA-C03): lessons, topic/mixed/timed-exam quizzes, progress and recommendations.

Product context, architecture rules and roadmap: `openspec/config.yaml`. Required behavior: `openspec/specs/`.

## Architecture

One Next.js app at the repo root with SQLite (Drizzle) and no HTTP API. Pages call domain functions in `src/server`; Server Actions handle changes. Content lives in `content/dva-c03`. Setup, settings and commands are in `README.md`.

Screens: signed-in pages sit in the sidebar of `src/components/app-shell`; a running practice quiz and a running exam have their own shells in `src/app/quiz/attempt/[attemptId]` (the exam's question list is `exam-panel.tsx`). Colors are the semantic tokens in `src/app/globals.css`, and `src/app/contrast.test.ts` checks their contrast.

## Who does what

- **Diego (director)**: sets goals, approves proposals and results. Technical and wants the reasoning: explain why, what was rejected and what it costs, without dumbing it down.
- **Hermes (orchestrator)**: explores, writes OpenSpec proposals, delegates, reviews diffs, reruns checks, reports.
- **Claude Code (implementer)**: writes code from an approved change, one task group at a time.

## Workflow

1. Propose: `openspec/changes/<name>/` with proposal, specs, design, tasks. Stop for approval.
2. Apply: one task group per delegation, tests first for domain logic.
3. Verify: the orchestrator reviews the diff against the engineering conventions in `openspec/config.yaml` and reruns the checks itself. Passing checks are not proof that code is well written or that content is correct.
4. Archive after approval.

Ask Diego before: committing, merging to `main`, pushing, deploying, spending money, or deleting data.

## Commands

- `pnpm check`: the gate (format check, lint, type check, tests, build)
- `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`
- `pnpm content:validate`, `content:check`, `content:fetch`, `content:hashes`, `content:reviewed`
- `pnpm db:migrate`, `pnpm db:generate`, `pnpm account:set <email>`
- `openspec validate --all --strict`

## Rules

- Follow the engineering conventions in `openspec/config.yaml`. Diego approved them; do not drop or change one without asking. Not reading every line does not lower the bar: code must be correct, clear and efficient enough to show in an interview.
- Never commit `.env*` files (except `.env.example`), databases, or cached AWS documentation (`content/.cache`).
- Questions follow `STYLE.md` in the content folder: grounded in cited AWS docs, never copied from real exams.
- Do not add dependencies without saying why in the design.
