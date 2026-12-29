# Tasks

## 1. Browser tests

- [x] 1.1 Add `@playwright/test` and install Chromium (orchestrator). Verify: `pnpm exec playwright --version`
- [x] 1.2 Config, setup with temporary database and test account, `test:e2e` script, ignore rules for reports. Verify: a smoke test passes and `data/app.sqlite` is unchanged
- [x] 1.3 Tests for the five flows in design.md. Verify: `pnpm test:e2e` passes three runs in a row
- [x] 1.4 Break one flow on purpose and confirm its test fails, then restore. Verify: failing output shown, `git diff` clean of the break
- [x] 1.5 Verify group: `pnpm check`, `pnpm test:e2e`

## 2. CI

- [x] 2.1 `.github/workflows/ci.yml` as in design.md. Verify: review of permissions and pinned SHAs
- [x] 2.2 README and `openspec/config.yaml` roadmap. Verify: `pnpm check`, `openspec validate --all --strict`
- [ ] 2.3 Push a branch, after the owner's approval. Verify: the Actions run is green (`gh run watch`)
