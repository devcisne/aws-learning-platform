# Proposal

## Why

Only questions record which version of the AWS documentation they were written from. Lessons list their source pages, but a change to those pages goes unnoticed.

## What Changes

- Each lesson's listed source pages are recorded with a fingerprint of their content in a committed file.
- `pnpm content:check` also lists lessons whose source pages changed or cannot be matched to the manifest.
- A new command records a lesson as reviewed, updating its fingerprints.

Out of scope: section-level citations for lessons, any change to the app or its screens, scheduled or CI runs, editing lesson text.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `question-bank`: the freshness check covers lessons as well as questions.

## Impact

Content tooling and content files (one new lock file). No database, Server Action or UI change, no new dependency.
