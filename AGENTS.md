# AWS Learning Platform

A private study app for the AWS Certified Developer – Associate exam (DVA-C02): lessons, topic/mixed/timed-exam quizzes, progress and recommendations.

Product context, architecture rules and roadmap: `openspec/config.yaml`. Required behavior: `openspec/specs/`.

## Status

The repo is moving from a NestJS + Next.js monorepo to one Next.js app (change `merge-into-single-app`). Until that lands, `apps/api` and `apps/web` are the running code. Do not add features to them.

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

## Commands (current code)

- `pnpm build`, `pnpm lint`
- `pnpm --dir apps/api test --run`, `pnpm --dir apps/web test --run`
- `pnpm --dir apps/api content:validate`, `content:check`, `content:fetch`
- `openspec validate --all --strict`

## Rules

- Follow the engineering conventions in `openspec/config.yaml`. Diego approved them; do not drop or change one without asking. Not reading every line does not lower the bar: code must be correct, clear and efficient enough to show in an interview.
- Never commit `.env*` files (except `.env.example`), databases, or cached AWS documentation (`content/.cache`).
- Questions follow `STYLE.md` in the content folder: grounded in cited AWS docs, never copied from real exams.
- Do not add dependencies without saying why in the design.
