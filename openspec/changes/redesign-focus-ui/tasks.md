# Tasks

Each group is delegated separately and reviewed before the next starts. "Gate" means `pnpm check` passes, the diff was reviewed against the engineering conventions, and the orchestrator compared screenshots of the changed screens with `mockup.html` in light, dark and at 390 px.

## 1. Foundation

- [ ] 1.1 Add the tokens, fonts and the contrast test; verify the test fails when a text color is made too light
- [ ] 1.2 Write failing tests for `topicAccuracies` (no answers, several attempts, unfinished attempt ignored, overdue exam included, removed topic ignored, another user's answers ignored), then implement it
- [ ] 1.3 Write failing tests for reading the `sidebar` cookie (missing, valid, malformed, unknown domain), then build `AppShell` with the sidebar, both kinds of collapsing and the phone menu; verify by component tests for `aria-expanded`, focus staying on the toggle, hidden links leaving the tab order, and scores failing without losing the links
- [ ] 1.4 Gate for group 1

## 2. Study, progress and login

- [ ] 2.1 Rebuild `/study` as the overview, send `/` there, and restyle the domain and topic pages, lessons included; verify new-user, failing-panel and signed-out cases by test
- [ ] 2.2 Restyle `/progress`, `/quiz/start`, login, registration, error and not-found pages; verify existing tests pass without weakening
- [ ] 2.3 Gate for group 2

## 3. Quiz and exam

- [ ] 3.1 Build `FocusShell` and the practice question screen with the action bar; verify focus still moves to the question and the feedback
- [ ] 3.2 Write failing tests for the question list statuses, jumping with an unsaved selection kept, the confirmation counts, cancelling, and the automatic finish while the dialog is open; then build `ExamShell`
- [ ] 3.3 Rebuild the summary with folded correct answers; verify focus moves to its heading when an attempt ends and not when a finished one is opened
- [ ] 3.4 Gate for group 3

## 4. Finish

- [ ] 4.1 Remove unused components, palette classes and styles; verify a search finds no Tailwind palette color or `dark:` variant in `src`
- [ ] 4.2 Independent review of the branch for accessibility, conventions and leftovers; verify each finding is fixed or listed for the owner
- [ ] 4.3 Compare every scenario of this change with a test or a recorded browser check, and update README; verify none is uncovered
- [ ] 4.4 Gate for group 4: `pnpm check`, `pnpm audit --prod`, `openspec validate --all --strict`

## Workflow follow-up

- The owner tries the app, lists adjustments, and approves the merge.
- Archive this change. Next: CI and browser tests.
