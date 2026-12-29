# Proposal

## Why

The gate (`pnpm check`) only runs when someone remembers to run it, and nothing exercises the app in a real browser. Both gaps have bitten: the logs lessons passed locally but were never committed (an ignore rule hid them), and a sign-out bug only showed up in a running app.

## What Changes

- A GitHub Actions workflow runs `pnpm check` and the browser tests from a clean checkout on every push and pull request.
- Playwright browser tests (Chromium) cover the main flows: log in and out, read a lesson, take a topic quiz, take a timed exam, see progress.
- `pnpm test:e2e` runs the same browser tests locally against a throwaway database.
- README and `openspec/config.yaml` roadmap updated (the config still says the content is in progress).

Out of scope: deployment, branch protection, visual snapshot tests, other browsers, mobile viewports, coverage thresholds, and `content:check` (it needs the uncommitted AWS documentation cache).

## Capabilities

### New Capabilities

None. This is tooling; no app behavior changes (`skip_specs`).

### Modified Capabilities

None.

## Impact

- Tooling: `.github/workflows/ci.yml`, `playwright.config.ts`, `e2e/`, `package.json`, `.gitignore`.
- New dev dependency: `@playwright/test`, plus a Chromium download on this laptop.
- No changes to DB schema, domain code, Server Actions, content or UI. If a browser test finds an app bug, it is reported and fixed separately.
- Cost: GitHub's free plan includes 2,000 Actions minutes a month for private repositories; a run should take a few minutes.
