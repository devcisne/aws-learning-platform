# Ticket 05 — Progress Dashboard v1

## Status

Implemented ✅

## Objective

Deliver the first progress analytics slice so an authenticated user can:

1. see high-level practice performance,
2. inspect recent completed attempts,
3. understand per-domain accuracy trends,
4. navigate to a dedicated progress dashboard page.

This ticket builds on Ticket 4 persisted answer data (`quiz_attempt_answers`, `quiz_attempt_answer_options`).

---

## Full implementation checklist

1. **Shared contracts (`packages/types`)**
   - Add progress DTO response contract for web/api compatibility.

2. **Backend progress API**
   - Add authenticated `GET /me/progress` endpoint.
   - Aggregate:
     - summary KPIs,
     - recent attempts,
     - domain performance.

3. **Backend module wiring**
   - Add `ProgressModule` with controller/service.
   - Register module in `AppModule`.

4. **Web BFF route**
   - Add `/api/me/progress` route handler with token refresh flow.

5. **Web data access layer**
   - Add `fetchMeProgress()` helper in `apps/web/src/lib/content-api.ts`.

6. **Progress UI widgets**
   - Render summary/recent/domain widgets in study flow.
   - Extract reusable widget component for reuse on dedicated progress page.

7. **Dedicated progress page**
   - Add `/progress` route and integrate reusable widgets.

8. **Auth/session correctness in SSR path**
   - Ensure server-side fetch path forwards cookie context when fetching `/api/me/progress`.

9. **Verification**
   - Build checks for shared types, api, and web.
   - Validate authenticated behavior in `/study` and `/progress`.

---

## Incremental execution batches (review gate after each batch)

1. **Batch A — Backend foundation (Completed ✅)**
   - Added `MeProgressResponseDto` in shared types.
   - Added authenticated `GET /me/progress`.
   - Added progress service/controller/module and `AppModule` wiring.

2. **Batch B — Web integration in study flow (Completed ✅)**
   - Added web BFF route `/api/me/progress`.
   - Added `fetchMeProgress()` helper.
   - Integrated progress panel into `/study`.

3. **Batch C — UI extraction + dedicated page (Completed ✅)**
   - Extracted `ProgressWidgets` component.
   - Added `/progress` page.
   - Added progress navigation links.

4. **Batch C.1 — SSR auth bugfix (Completed ✅)**
   - Fixed server-side authenticated fetch by forwarding request cookie header in `fetchMeProgress()`.

5. **Batch D — Filtered analytics UX parity (Completed ✅)**
   - Wired backend progress filter capabilities through BFF and web data helper.
   - Added `/progress` filter controls (`mode`, `from`, `to`, `recentLimit`).
   - Added lightweight recent-window trend display in `ProgressWidgets`.

---

## Scope for this ticket

### In scope
- Authenticated progress aggregate endpoint (`/me/progress`)
- Summary + recent attempts + domain accuracy analytics
- Study-page progress preview + dedicated dashboard page
- Reusable progress presentation component
- SSR cookie-forwarding fix for authenticated server-side fetches

### Out of scope
- Recommendation engine (`/me/recommendations`) — Ticket 6
- Advanced longitudinal analytics/data science
- Timed exam simulation UX changes — Ticket 7

---

## API contract (current)

### `GET /me/progress`

Response shape (`MeProgressResponseDto`):

- `summary`
  - `attemptsCompleted`
  - `questionsAnswered`
  - `correctAnswers`
  - `accuracyPercent`
- `recentAttempts[]`
  - `attemptId`, `mode`, `topicId`, `totalQuestions`, `answeredCount`, `correctCount`, `scorePercent`, `startedAt`, `finishedAt`
- `domainPerformance[]`
  - `domainId`, `domainTitle`, `answeredCount`, `correctCount`, `accuracyPercent`

> Note: filter support is now surfaced end-to-end from `/progress` UI to backend API.

---

## Frontend architecture notes

- BFF route:
  - `apps/web/src/app/api/me/progress/route.ts`
- Data helper:
  - `apps/web/src/lib/content-api.ts` → `fetchMeProgress()`
- Reusable widgets:
  - `apps/web/src/components/progress-widgets.tsx`
- Pages:
  - `apps/web/src/app/study/page.tsx`
  - `apps/web/src/app/progress/page.tsx`

---

## Validation and error handling expectations

- `401` unauthenticated → UI should show login prompt / hidden widgets.
- Backend auth via JWT guard (`JwtAuthGuard`).
- SSR fetch path must include cookie forwarding for authenticated context.

---

## Verification checklist (Definition of Done for current completed batches)

### Data/API
- [x] `MeProgressResponseDto` added to shared types
- [x] `GET /me/progress` implemented and guarded
- [x] Progress module wired in API app module

### Web
- [x] `/api/me/progress` BFF route implemented
- [x] `fetchMeProgress()` added to web data helper
- [x] Study page shows progress widgets for authenticated users
- [x] Dedicated `/progress` page implemented
- [x] Shared progress widgets component extracted
- [x] SSR cookie-forwarding fix applied for authenticated server fetch context
- [x] Progress filters wired end-to-end (`mode`, `from`, `to`, `recentLimit`)
- [x] Lightweight trend indicator added to progress dashboard widgets

### Stability
- [x] `pnpm --filter @aws-learning-platform/types build`
- [x] `pnpm --dir apps/api build`
- [x] `pnpm --dir apps/web build`

---

## Commit traceability (recent)

- `03d26d7` — `feat(api): add authenticated /me/progress endpoint`
- `02a3284` — `feat(web): add study progress panel via authenticated proxy`
- `c01394a` — `feat(api): add progress filters to me/progress endpoint`

---

## Handoff / next step

Ticket 5 is complete. Next planned ticket is **Ticket 6 — Recommendations + weak-topic loop**.
