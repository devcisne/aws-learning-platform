# Proposal

## Why

Signed-in users are logged out on their next full page load after visiting `/study` or `/progress`. Those pages fetch progress and recommendations during server rendering by forwarding the browser's refresh cookie to the BFF. The BFF rotates the refresh token, but the new cookie lands on a server-to-server response and never reaches the browser. On the next load the browser presents the now-revoked token, the API treats it as token reuse, and it revokes every session for that user. Registration redirects to `/study`, so every new user hits this right away.

## What Changes

- `/study` and `/progress` fetch the signed-in user's progress and recommendations in the browser (TanStack Query with the in-memory access token) instead of during server rendering. Public content (exam domains and topics) stays server-rendered.
- The cookie-forwarding server helpers `fetchMeProgress` and `fetchMeRecommendations` are replaced with browser-side helpers that take the authenticated fetcher, matching `lib/quiz-api.ts`.
- Authenticated BFF route handlers forward the caller's `Authorization: Bearer` token when one is present, and refresh from the cookie only when none is supplied. Today every call rotates the refresh token even though the browser already holds a valid access token, which also races when two requests go out in parallel.
- The progress and recommendations panels gain explicit loading, signed-out, and error states, since they no longer arrive pre-rendered.

Out of scope:
- The `/api/:path*` rewrite in `next.config.ts` that shadows dynamic BFF routes. That is a separate change; the dynamic route handlers still get the bearer-forwarding helper so they behave correctly once the rewrite is fixed.
- Changes to the API's refresh-token reuse detection, which stays strict.
- The full-page error shown when an answer or finish action fails on the attempt page.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `auth`: BFF route handlers forward a supplied bearer access token and refresh from the cookie only as a fallback; server rendering must never rotate the refresh token.
- `progress-analytics`: the progress UI loads data in the browser instead of during server rendering with forwarded cookies (this replaces the requirement that mandated cookie forwarding).

## Impact

- **DB / migrations**: none.
- **API (`apps/api`)**: none.
- **Contracts (`packages/types`)**: none.
- **Web BFF**: a new shared access-token resolver in `apps/web/src/lib`, used by `app/api/me/progress`, `app/api/me/recommendations`, `app/api/quiz-attempts/start`, and `app/api/quiz-attempts/[id]/{route,answer,finish}`.
- **Web UI**: `app/study/page.tsx` and `app/progress/page.tsx` render client components for the signed-in panels; `lib/content-api.ts` loses its cookie-forwarding helpers; new browser-side helpers and hooks for progress and recommendations. `ProgressWidgets` and `RecommendationCards` are reused unchanged.
