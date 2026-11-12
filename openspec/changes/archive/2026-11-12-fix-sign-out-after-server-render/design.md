# Design

## Context

See proposal.md (Why). Current state that shapes the approach:

- `app/study/page.tsx` and `app/progress/page.tsx` are async server components. They call `fetchMeProgress` / `fetchMeRecommendations` from `lib/content-api.ts`, which forward `cookies().toString()` to the BFF routes `/api/me/progress` and `/api/me/recommendations`. `/study` fires both in parallel with the same refresh token.
- Every authenticated BFF route calls `refreshAccessToken()` (`lib/refresh-access-token.ts`): it exchanges the refresh cookie for a new pair and sets the rotated cookie on the route's response. When the caller is a server render, that response goes back to the server, not the browser.
- The API revokes **all** of a user's sessions when a revoked refresh token is presented (reuse detection). That is correct and stays.
- In the browser, `AuthProvider` refreshes once on mount and keeps the access token in memory. `createAuthedFetch` sends it as `Authorization: Bearer`, deduplicates concurrent refreshes, and retries once after a 401. The BFF routes currently ignore that header and rotate anyway.
- `ProgressWidgets` and `RecommendationCards` are plain presentational components (no hooks, no server-only APIs), so they work inside client components unchanged.
- Reproduced in headless Chrome: register (lands on `/study`), then a full load of `/quiz/start` → `POST /api/auth/refresh` 401 "Refresh token reuse detected", shown as signed out.

## Goals / Non-Goals

**Goals:**
- Nothing that runs during server rendering ever exchanges the refresh token.
- A browser request that already carries a valid access token never rotates the refresh token.
- No regression in the signed-out experience: pages still render their public content.

**Non-Goals:**
- Server-rendering per-user data. That would need the refresh exchange to happen in middleware (which can set cookies on the browser response); not worth the complexity for two panels.
- Relaxing reuse detection (for example, a grace window for recently rotated tokens).
- Fixing the `next.config.ts` rewrite that shadows dynamic BFF routes.

## Decisions

### 1. Fetch per-user panels in the browser
New client components, `StudyProgressPanel` / `StudyRecommendationsPanel` on `/study` and `ProgressDashboardPanel` on `/progress`, each use a `useQuery` hook (`useMeProgress(query)`, `useMeRecommendations(query)`) keyed on the query params and enabled only when `useAuth().status === 'authenticated'`. They render the existing `ProgressWidgets` / `RecommendationCards`. The server pages keep fetching `fetchExamDomains` and pass `searchParams` into the client panel as props, so `/progress` filters still work through the plain GET form.
- *Alternative*: keep server rendering but stop rotating, for example with a server-only "peek" endpoint that validates the refresh token without rotating it. Rejected: it weakens the rotation guarantee and adds an API surface just for SSR.
- *Alternative*: do the refresh in Next middleware and pass the access token to the render. Rejected for now (see Non-Goals); possible later if SEO or first-paint for per-user data matters.
- Follows the playbook: TanStack Query owns server state, route files stay thin, rendering stays in presentational components.

### 2. Browser-side data helpers in `lib/me-api.ts`
`fetchMeProgress(query, fetcher)` and `fetchMeRecommendations(query, fetcher)` mirror `lib/quiz-api.ts`: they build the URL with `toDefinedStringEntries`, call the injected `authedFetch`, and throw the existing typed `ApiError` (moved from `quiz-api.ts` to a shared `lib/api-error.ts` so both modules use it; `quiz-api.ts` re-exports it so existing imports keep working). The cookie-forwarding versions are deleted from `content-api.ts`, which keeps only the public helpers, so the bug cannot be reintroduced by importing them.
- A 401 that survives `authedFetch`'s one refresh-and-retry means signed out. The panels show the signed-out state for it, not the error state.

### 3. Shared BFF access-token resolver
`resolveAccessToken(request)` in `lib/resolve-access-token.ts` returns the incoming `Authorization: Bearer <token>` when present (no refresh). Otherwise it falls back to `refreshAccessToken()`, keeping today's result shape (`{ accessToken } | { errorResponse }`). All six authenticated routes switch to it. When the API rejects a forwarded token with 401, the route returns it unchanged. `createAuthedFetch` already reacts by refreshing through `/api/auth/refresh` (whose response does reach the browser, so its rotated cookie is stored) and retrying.
- *Alternative*: on a 401 from the API, have the BFF refresh from the cookie and retry server-side. Rejected: it duplicates `authedFetch`'s retry and creates a second concurrent refresh path, the same parallel-rotation race this change removes.
- The cookie fallback stays so that callers without a token in memory (for example, the first request right after a hard refresh, before `AuthProvider` finishes) still work.

### 4. Loading and signed-out states
While `useAuth().status === 'loading'` or the query is pending, the panel shows a compact loading line. When the user is unauthenticated: on `/progress`, "Please log in to view your progress." with a login link (the same message as today); on `/study`, the panels render nothing (as today, where a `null` result hid them). Errors show an inline message inside the panel.

## Risks / Trade-offs

- [Per-user panels now appear after hydration instead of in the first HTML] → acceptable for an authenticated dashboard; a loading line avoids layout confusion.
- [A forwarded bearer token is trusted by the BFF without checking it] → the BFF never trusted tokens itself; the API's `JwtAuthGuard` still validates every request, and the BFF only passes the header through.
- [Any remaining server-side caller of a refreshing route would reintroduce the bug] → the cookie-forwarding helpers are deleted, and a test asserts that `content-api.ts` exports no per-user fetchers. The regression browser check covers the reported path.
- [Two concurrent cookie-only requests can still race] → after this change the only cookie-only callers are `AuthProvider`'s mount refresh and `authedFetch`'s deduplicated refresh. That is one at a time per page.

## Migration Plan

No data or API migration. Deploy is web-only. Rollback: revert the web commit. Users already signed out by the bug just log in again; nothing persistent is affected.
