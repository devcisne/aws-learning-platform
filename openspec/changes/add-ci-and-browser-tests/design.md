# Design

## Context

`pnpm check` passes on a clean clone with no env files or documentation cache (measured: 25 s on the laptop). The repository is private, on GitHub, with no workflows.

## Decisions

**GitHub Actions, one job.** Checkout, pnpm (version from `packageManager`), Node from `.nvmrc`, `pnpm install --frozen-lockfile`, `pnpm check`, install Chromium, `pnpm test:e2e`. `contents: read` only, no secrets, a 15-minute timeout, superseded runs cancelled. Third-party actions pinned to a commit SHA.
Rejected: CodeBuild (needs AWS resources and costs money); a pre-push git hook (skippable, and not a clean checkout, so it would have missed the ignored lessons). Cost: split jobs would give clearer red/green per step but install twice.

**Run on every branch push**, because merges happen locally and a failure should show before `main`. Cost: some duplicate runs on pull requests.

**It reports, it does not block.** Private repositories on the free plan have no branch protection. Rejected: paying for it, or making the repository public.

**Playwright.** Rejected: Cypress (heavier, weaker multi-tab and server handling); Vitest browser mode (tests components, not the running app). Cost: one more dev dependency and a browser download.

**Tests run against the production build**, served on port 3100 with `DATABASE_PATH` in a temporary directory, migrated and given one test account during setup. The real `data/app.sqlite` is never opened. Rejected: `next dev` (not what would be deployed) and a fake session (would skip the login we want to test).

**`test:e2e` stays out of `pnpm check`.** The local gate stays fast and needs no browser; CI runs both. Cost: a browser failure can first appear in CI.

**Tests select by role and label, never by CSS class**, and derive expectations from what is on screen, so editing content does not break them. No fixed sleeps; retries 0, so flakiness is visible.

## Flows

1. Signed out: a protected page redirects to login; a wrong password shows an error.
2. Log in, open a topic, open a lesson, use next/previous, log out.
3. Topic quiz: answer, see the explanation, finish, see the result.
4. Timed exam: start, save an answer, reload and find it saved, finish, see the result.
5. The finished attempt appears in Progress.

Timer expiry and scoring stay in the existing unit tests.

## Risks

- The exam flow depends on timing: it never waits for the clock.
- `next build` replaces `.next`, so a locally running app needs a restart after `pnpm check` (already true today).
