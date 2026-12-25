# Proposal

## Why

The overview leads with one recommended topic, so its ranking matters. The current formula has two flaws, found while moving it unchanged into the new app:

- **Volume has no effect.** The term reaches its maximum after a single answer, so every topic gets the same 5 points.
- **Recency works backwards.** Of two equally weak topics, the one practiced yesterday ranks above the one left alone for a month. For exam preparation it should be the other way round, because knowledge fades. The effect is also tiny: at most 2.4 of 100 points.

## What Changes

- The volume term is removed.
- Recency is replaced by staleness, which grows evenly from 0 on the day of practice to 100 after 30 days.
- `priorityScore = round(0.8 * weakness + 0.2 * staleness)`.

Weakness still decides most of the ranking: a full month without practice counts as much as 25 points of accuracy.

| Topic | Now | New |
|---|---|---|
| 50% correct, practiced yesterday | 38 | 41 |
| 50% correct, a month ago | 36 | 60 |
| 70% correct, today | 26 | 24 |
| 90% correct, a month ago | 12 | 28 |

Out of scope: how many answers a topic needs (3), confidence, tie-breaks, and the page.

## Capabilities

### Modified Capabilities

- `recommendations`: priority scoring.

## Impact

- **Domain code:** `src/server/progress/recommendation-scoring.ts` and its tests, two tests in `recommendations.test.ts`.
- **README:** one line that names volume as a ranking factor.
- **Web, database, content, dependencies:** none. Scores are computed on each read, so nothing stored changes.
