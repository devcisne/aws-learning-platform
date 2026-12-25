# Design

## Context

See proposal.md. Scoring is one pure function, `scoreTopic`. Priority is computed when the page is read and never stored.

## Decisions

### 1. Remove volume instead of repairing it
Volume could mean two opposite things: many answers make the accuracy more trustworthy, or many answers mean the topic had enough attention. The minimum of 3 answers already filters out noise, and confidence already reports how much data there is.

*Rejected:* rescaling it, for example to 50 answers. It would push topics the user already practices a lot further up.

### 2. Linear staleness over 30 days
`staleness = min(days, 30) / 30 * 100`, with whole days as counted today. No jumps between two days, and one number to explain.

*Rejected:* steps, as today, because a topic would jump in rank overnight. *Rejected:* a real forgetting curve per topic. It needs far more answers than one person produces before the exam, and it is harder to explain.

### 3. Weights 0.8 and 0.2
With equal staleness the weaker topic always wins. Staleness can lift a topic by at most 20 points, the same as 25 points of accuracy. Both inputs are within 0-100, so the clamp is no longer needed.

## Risks / Trade-offs

- [A strong topic that was left alone for a month can rank above a fairly good one practiced today] → Intended: it is a reminder to refresh. A topic below 75% practiced today still ranks above a perfect one left for a month.
- [The weights are a judgement, not measured] → They are two constants in one file.

## Migration Plan

None. **Rollback:** revert the commit.
