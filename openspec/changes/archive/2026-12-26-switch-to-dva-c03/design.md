# Design

## Context

See proposal.md. The official guide is at `https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/`, with a Markdown version of every page.

## Decisions

### 1. Replace, do not support both
One exam code, one folder. DVA-C02 stays in Git history.
*Rejected:* a setting for the exam. Nobody can use the second value.

### 2. Watch the guide's Markdown pages
`blueprint.guide` becomes `{ url, fetchedAt, pages: [{ url, sha256 }] }`: `url` is the page for people, `pages` are the main page, the four domain pages and the in-scope services page. `content:fetch` compares each page and names every one that changed. The same robots, pacing and User-Agent rules apply.
*Rejected:* the PDF, as before. AWS rebuilds it daily (it was last modified on the day this was written), so its hash can change while the text does not.
*Cost:* five more requests per fetch, about one second each.

### 3. Skills with their ids
A task statement is `{ id, text, skills: [{ id, text }] }`. Questions keep pointing at a task statement, which is the level the guide weights and the validation knows.
*Rejected:* pointing questions at skills. It is finer than anything the app shows today and can be added when coverage per skill is wanted.

### 4. Domain slugs
`deployment` becomes `testing-and-deployment`, the name AWS uses now. The others stay. No stored attempt is affected: the only databases so far were trial copies, which are deleted.

### 5. A topic appears when it has content
`structure.json` lists only topics that have lessons. The full list is in `PLAN.md`, so the sidebar never shows empty topics.
*Cost:* the plan and the structure must be kept in step by hand.

### 6. Existing content
`lambda-fundamentals` becomes `lambda-functions`, `api-gateway-integration` becomes `api-gateway`, `iam-policy-evaluation` becomes `iam-policies`. The question about duplicate SQS messages stays with Lambda functions until "Lambda events and errors" exists. The API Gateway and IAM lessons remain placeholders.

## Risks / Trade-offs

- [AWS may still correct a guide this new] → The page hashes report it.
- [Lessons can go stale unnoticed, because only questions store section hashes] → Each lesson lists its sources. Tracking them like questions is proposed separately if the sample is accepted.

## Migration Plan

None. **Rollback:** revert the commits.
