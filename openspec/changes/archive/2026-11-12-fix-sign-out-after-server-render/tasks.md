# Tasks

## 1. BFF access-token resolver

- [x] 1.1 Write failing tests for `resolveAccessToken` in `apps/web/src/lib/resolve-access-token.test.ts` (mock `next/headers` cookies and `fetch`): a bearer header is returned as-is with no call to `/auth/refresh`; without a header it falls back to the cookie refresh and sets the rotated cookie; with neither it returns a 401 error response; then implement `lib/resolve-access-token.ts` and verify `pnpm --dir apps/web test -- --run resolve-access-token` passes
- [x] 1.2 Switch `app/api/me/progress`, `app/api/me/recommendations`, `app/api/quiz-attempts/start`, and `app/api/quiz-attempts/[id]/{route,answer,finish}` to `resolveAccessToken(request)`; verify `pnpm --dir apps/web build` passes and, with `pnpm dev`, a `curl` with `Authorization: Bearer <token>` to `/api/me/progress` returns 200 without a `set-cookie` header

## 2. Browser-side data helpers

- [x] 2.1 Move `ApiError` to `lib/api-error.ts` (re-exported from `lib/quiz-api.ts`); verify the existing quiz tests still pass with `pnpm --dir apps/web test -- --run`
- [x] 2.2 Write failing tests for `lib/me-api.ts` `fetchMeProgress` / `fetchMeRecommendations` with a mocked fetcher (query params passed through, typed `ApiError` with status on failure); implement them and verify the tests pass
- [x] 2.3 Delete the cookie-forwarding `fetchMeProgress` / `fetchMeRecommendations` from `lib/content-api.ts` and add a test asserting `content-api.ts` exports only the public helpers; verify the test passes

## 3. Client panels

- [x] 3.1 Write failing `renderHook` tests for `useMeProgress` / `useMeRecommendations` (disabled while auth is loading or unauthenticated, keyed on the query, map a 401 `ApiError` to a signed-out result); implement them and verify the tests pass
- [x] 3.2 Write failing Testing Library tests for `ProgressDashboardPanel` (loading line, "Please log in to view your progress." with login link when signed out, error message on failure, `ProgressWidgets` on success) and the `/study` panels (render nothing when signed out); implement the panels and verify the tests pass
- [x] 3.3 Make `app/study/page.tsx` and `app/progress/page.tsx` render the client panels (server keeps `fetchExamDomains` and passes `searchParams` to the panel); verify `pnpm --dir apps/web build` and `pnpm --dir apps/web lint` pass

## 4. End-to-end verification

- [x] 4.1 With `pnpm dev` in headless Chrome: register through the UI (lands on `/study`), confirm the progress and recommendation panels load, open `/progress` with filters, then do full page loads of `/quiz/start` and `/study` and confirm the user is still signed in and no `/api/auth/refresh` call returns "Refresh token reuse detected"
- [x] 4.2 Repeat the timed-exam browser check (start, answer, reload mid-exam, time-out summary, `/progress`) without the earlier registration workaround and confirm it passes; verify `openspec validate fix-sign-out-after-server-render --strict` passes

## Workflow follow-up

- Archive the change with `/opsx:archive` once implementation is verified.
