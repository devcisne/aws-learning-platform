# Ticket 06 — Recommendations + Weak-Topic Loop

## Status

Implemented ✅

## Objective

Deliver the first recommendation slice so an authenticated user can:

1. receive actionable “what to study next” recommendations,
2. see weak domains/topics derived from real attempt data,
3. jump directly into remediation (review topic content or retry topic quiz).

This ticket builds on Ticket 4/5 attempt + answer history and progress aggregates.

---

## Full implementation checklist

1. **Shared contracts (`packages/types`)**
   - Add recommendation query/request and response DTOs.
   - Keep response explainable (score + rationale + stats + actions).

2. **Backend recommendations API**
   - Add authenticated `GET /me/recommendations` endpoint.
   - Aggregate answer history by topic/domain.
   - Compute deterministic priority score + confidence + rationale.

3. **Backend module wiring**
   - Add recommendations module/controller/service.
   - Register module in `AppModule`.

4. **Web BFF route**
   - Add `/api/me/recommendations` route handler with current auth refresh flow.

5. **Web data access layer**
   - Add `fetchMeRecommendations()` helper in web lib.

6. **Recommendations UI**
   - Add reusable recommendation cards component.
   - Render recommendations on `/study` (primary) and optionally `/progress`.
   - Include direct actions:
     - review topic content
     - retry topic quiz

7. **UX states**
   - Loading state for recommendation fetch.
   - Empty state for insufficient history.
   - Error state for API failures.

8. **Verification**
   - Build checks for `types`, `api`, and `web`.
   - Validate recommendations against known seeded history patterns.

---

## Incremental execution batches (review gate after each batch)

1. **Batch A — Contracts + backend scaffolding**
   - Add DTO skeletons in `packages/types`.
   - Add recommendations module/controller/service skeleton.
   - Wire module in `AppModule`.

2. **Batch B — Backend aggregation + scoring logic**
   - Topic/domain aggregation from quiz answer history.
   - Deterministic recommendation scoring + confidence + rationale.
   - Implement `GET /me/recommendations`.

3. **Batch C — Web BFF + data helper**
   - Add `/api/me/recommendations` BFF route.
   - Add typed web helper `fetchMeRecommendations()`.
   - Align auth/error behavior with `/api/me/progress`.

4. **Batch D — Recommendations UI + actions**
   - Implement `RecommendationCards` component.
   - Render recommendation list with rationale/stats.
   - Wire actions:
     - `/study/topic/[topicId]`
     - `/quiz/start?mode=topic&topicId=<id>`

5. **Batch E — Verification + docs sync**
   - Build checks (`types`, `api`, `web`).
   - Manual checks for authenticated users with/without history.
   - Update this ticket status and `implementation-plan.local.md` snapshot.

**Execution rule:** stop after each batch and wait for explicit review/approval before continuing.

### Batch completion record

- [x] **Batch A — Contracts + backend scaffolding**
  - Added `MeRecommendationsQueryDto`, `MeRecommendationsResponseDto`, and confidence type in shared contracts.
  - Added recommendations API module/controller/service scaffold and `/me/recommendations` route.
  - Wired `RecommendationsModule` in `AppModule`.

- [x] **Batch B — Backend aggregation + scoring logic**
  - Implemented topic/domain answer aggregation from completed attempts.
  - Implemented deterministic scoring heuristic, confidence tiers, and rationale generation.
  - Implemented fallback-compatible empty result behavior via stable response shape.

- [x] **Batch C — Web BFF + data helper**
  - Added `/api/me/recommendations` BFF route with auth refresh and query allowlist pass-through.
  - Added `fetchMeRecommendations()` helper in web content API.

- [x] **Batch D — Recommendations UI + actions**
  - Added `RecommendationCards` component with stats/rationale/action rendering.
  - Integrated recommendations section into `/study` page.
  - Wired remediation links (`reviewTopicHref`, `retryQuizHref`).

- [x] **Batch E — Verification + docs sync**
  - Build checks completed for `types`, `api`, and `web`.
  - Ticket and implementation plan docs synchronized.

---

## Scope for this ticket

### In scope
- Authenticated recommendation endpoint (`/me/recommendations`)
- Weak-topic/domain derivation from answered quiz history
- Explainable recommendation cards in web UI
- Direct remediation actions (review topic / retry topic quiz)

### Out of scope
- ML/AI recommendation models
- Long-term study calendar/scheduler
- Notification systems
- Exam timer behavior changes (Ticket 7)

---

## API contract (draft)

### `GET /me/recommendations`

Query params (optional):
- `limit` (default `5`, max `20`)
- `mode` (`topic | mixed | exam`) to align with user practice mode focus
- `minAnswered` (default `3`) minimum answered questions required per topic for inclusion

Response (draft):
```ts
type MeRecommendationsResponseDto = {
  generatedAt: string;
  summary: {
    consideredTopics: number;
    returnedTopics: number;
    filtering: {
      mode?: 'topic' | 'mixed' | 'exam';
      minAnswered: number;
      limit: number;
    };
  };
  recommendations: Array<{
    topicId: string;
    topicTitle: string;
    domainId: string;
    domainTitle: string;
    priorityScore: number; // 0..100
    confidence: 'low' | 'medium' | 'high';
    rationale: string;
    stats: {
      answeredCount: number;
      correctCount: number;
      accuracyPercent: number;
      lastAnsweredAt: string | null;
      daysSinceLastAttempt: number | null;
    };
    actions: {
      reviewTopicHref: string;
      retryQuizHref: string;
    };
  }>;
};
```

---

## Recommendation logic (specific MVP heuristic)

For each topic candidate:

1. **Aggregate base stats**
   - `answeredCount`, `correctCount`, `accuracyPercent`, `lastAnsweredAt`

2. **Apply minimum-history gate**
   - Exclude topic if `answeredCount < minAnswered`

3. **Compute score components**
   - `weaknessScore = 100 - accuracyPercent` (weight 0.60)
   - `volumeScore = clamp(log2(answeredCount + 1) * 20, 0, 20)` (weight 0.25)
   - `recencyScore` from days-since-last-attempt:
     - 0–3 days => 20
     - 4–7 days => 14
     - 8–14 days => 8
     - >14 days => 4
     - no timestamp => 0
     (weight 0.15)

4. **Final priority score**
   - `priorityScore = round(clamp(weaknessScore*0.60 + volumeScore*0.25 + recencyScore*0.15, 0, 100))`

5. **Confidence classification**
   - `high` if `answeredCount >= 20`
   - `medium` if `answeredCount >= 8`
   - `low` otherwise

6. **Rationale string template**
   - Example:
     - `"42% accuracy over 19 questions; last attempted 6 days ago."`

7. **Ordering and return**
   - Sort by `priorityScore DESC`, tie-breaker `answeredCount DESC`, then `topicTitle ASC`
   - Return top `limit`

---

## Fallback behavior (explicit)

1. **No completed attempts at all**
   - `200 OK` with empty `recommendations`
   - `summary.consideredTopics = 0`
   - UI message: “Complete a few quiz attempts to unlock personalized recommendations.”

2. **Attempts exist but no topic meets `minAnswered` threshold**
   - `200 OK` with empty `recommendations`
   - include summary indicating strict threshold result
   - UI CTA: start a topic quiz

3. **Mode filter produces no matches**
   - `200 OK` with empty `recommendations`
   - UI suggests clearing filter

4. **Recommendation scoring errors / transient backend issues**
   - return standard error contract (`500`)
   - UI fallback card: “Couldn’t load recommendations right now. Try again.”

---

## Validation and error handling expectations

- `401` unauthenticated
- `400` invalid query params (`limit`, `mode`, `minAnswered`)
- `200` empty recommendations for legitimate no-data cases
- Stable JSON error format from Nest exception layer

---

## Verification checklist (Definition of Done)

### Data/API
- [x] Recommendation DTOs added to shared types
- [x] `GET /me/recommendations` implemented and guarded
- [x] Deterministic scoring yields stable ordered output for same dataset
- [x] Fallback/no-data behaviors return expected payloads

### Web
- [x] `/api/me/recommendations` BFF route implemented
- [x] Recommendations render with rationale + stats + actions
- [x] Review/retry links navigate correctly
- [x] Empty/loading/error states implemented

### Stability
- [x] `pnpm --filter @aws-learning-platform/types build`
- [x] `pnpm --dir apps/api build`
- [x] `pnpm --dir apps/web build`
- [x] Ticket 5 progress dashboard behavior remains stable

---

## Risks and mitigations

- **Risk:** Recommendations feel arbitrary.
  - **Mitigation:** deterministic weighted formula + explicit rationale.

- **Risk:** Sparse history creates noisy ranking.
  - **Mitigation:** `minAnswered` threshold + confidence tiers + explicit empty state.

- **Risk:** Over-complex algorithm slows delivery.
  - **Mitigation:** lock MVP heuristic and iterate in later tickets.

---

## Handoff to Ticket 7

Ticket 7 can reuse recommendation outputs for pre-exam readiness guidance and targeted simulation preparation.
