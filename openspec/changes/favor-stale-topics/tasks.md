# Tasks

## 1. Scoring

- [ ] 1.1 Change the tests of `recommendation-scoring` first (weights, equal weakness ranks the staler topic higher, 0, 15, 30 and 60 days, no volume effect) and see them fail, then change the formula
- [ ] 1.2 Update the two ordering tests in `recommendations.test.ts` that assert the old recency, and the README line; verify a search finds no mention of the volume term in `src` or README
- [ ] 1.3 Gate: `pnpm check`, `openspec validate --all --strict`, and the four examples of the proposal's table are reproduced by tests
