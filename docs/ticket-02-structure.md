# Ticket 02 — DVA-C02 Structure Browsing

## Status

Implemented ✅

## Objective
Deliver the first true **vertical slice** (backend + frontend) so users can browse the DVA-C02 learning structure end-to-end:

`Exam (DVA-C02) -> Domains -> Topics -> Lessons`

This ticket establishes the content foundation used by all quiz and progress tickets that follow.

---

## Full implementation checklist

1. **Data model (backend)**
   - Add entities: `Exam`, `Domain`, `Topic`, `Lesson`
   - Define relationships and ordering fields
   - Keep schema SQLite-friendly and Postgres-portable

2. **Migration + DB safety**
   - Generate migration via TypeORM CLI
   - Apply migration on local DB
   - Validate table creation + FKs

3. **Seed data (minimum representative set)**
   - Seed one `Exam` row (`dva-c02`)
   - Seed multiple domains
   - Seed topics per domain
   - Seed at least one lesson per topic

4. **Read APIs**
   - `GET /exam/:code/domains`
   - `GET /topics/:id/lessons`
   - Return stable payload shape for web consumption

5. **Frontend pages/components**
   - Domains list view
   - Topic list under selected domain
   - Lesson content view
   - Wire to live API (no mock data)

6. **UX states**
   - Loading states per page
   - Empty states when no data
   - Error states for failed fetches

7. **Verification**
   - API endpoint checks with real seeded data
   - UI navigation flow works: Domain -> Topic -> Lesson
   - Build passes (api + web)
   - No auth regressions from Ticket 1

---

## Scope for this ticket

### In scope
- Backend entities + migration + seed + read endpoints
- Web browsing pages for structure traversal
- Minimal styling with clear readability

### Out of scope
- Authoring/admin UI for content management
- Rich text editor
- Full markdown rendering features (advanced plugins)
- Quiz interaction (starts in Ticket 3+)

---

## Proposed entity details

### `Exam`
- `id` (uuid)
- `code` (unique, e.g., `dva-c02`)
- `title`
- `description` (nullable)
- `isActive` (boolean)
- `createdAt`, `updatedAt`

### `Domain`
- `id` (uuid)
- `examId` (FK)
- `slug` (unique within exam)
- `title`
- `description` (nullable)
- `weightPercent` (nullable int)
- `sortOrder` (int)

### `Topic`
- `id` (uuid)
- `domainId` (FK)
- `slug` (unique within domain)
- `title`
- `description` (nullable)
- `sortOrder` (int)

### `Lesson`
- `id` (uuid)
- `topicId` (FK)
- `slug` (unique within topic)
- `title`
- `summary` (nullable)
- `contentMarkdown` (text)
- `awsDocsUrl` (nullable)
- `sortOrder` (int)
- `isPublished` (boolean)

---

## API contract (draft)

### `GET /exam/dva-c02/domains`

Response (example):
```json
{
  "exam": { "id": "...", "code": "dva-c02", "title": "AWS Certified Developer - Associate" },
  "domains": [
    {
      "id": "...",
      "slug": "development-with-aws-services",
      "title": "Development with AWS Services",
      "sortOrder": 1,
      "topics": [
        { "id": "...", "slug": "lambda", "title": "AWS Lambda", "sortOrder": 1 }
      ]
    }
  ]
}
```

### `GET /topics/:id/lessons`

Response (example):
```json
{
  "topic": { "id": "...", "title": "AWS Lambda", "slug": "lambda" },
  "lessons": [
    {
      "id": "...",
      "title": "Lambda basics",
      "slug": "lambda-basics",
      "summary": "Execution model, triggers, and scaling",
      "contentMarkdown": "# Lambda basics...",
      "awsDocsUrl": "https://docs.aws.amazon.com/lambda/",
      "sortOrder": 1
    }
  ]
}
```

---

## Frontend implementation notes

- Keep routing simple and explicit (App Router):
  - `/study` (exam overview + domains list)
  - `/study/domain/[domainId]` (topic list for selected domain)
  - `/study/topic/[topicId]` (lesson list/detail)
- Web uses thin BFF/proxy routes:
  - `/api/exam/[code]/domains`
  - `/api/topics/[id]/lessons`
- Prefer server-side fetch in route components for initial implementation.
- Reuse existing shared UI components where possible; avoid design detours.

---

## Validation and error handling expectations

- 404 when exam code or topic ID is not found
- 400 for invalid ID format where applicable
- Stable JSON error format from Nest exception layer
- Frontend should show user-friendly fallback messages

---

## Verification checklist (Definition of Done)

### Data
- [x] Migration generated and committed
- [x] Migration applied successfully
- [x] Seed data inserted and queryable

### API
- [x] `/exam/:code/domains` returns domains + nested topics
- [x] `/topics/:id/lessons` returns lesson list/content
- [x] Error cases return expected status codes

### UI
- [x] User can navigate Domain -> Topic -> Lesson
- [x] Loading state implemented (`/study/loading.tsx` generic segment loading)
- [x] Empty state implemented
- [x] Error state implemented

### Stability
- [x] `pnpm --dir apps/api build` passes
- [x] `pnpm --dir apps/web build` passes
- [x] Ticket 1 auth endpoints still working

---

## Risks and mitigations

- **Risk:** Over-seeding too much content slows ticket scope.
  - **Mitigation:** Seed a representative subset only.
- **Risk:** API response churn breaks UI quickly.
  - **Mitigation:** lock response shape in this doc before coding.
- **Risk:** Schema too rigid for upcoming quiz model.
  - **Mitigation:** keep IDs/relations normalized and add optional fields conservatively.

---

## Handoff to Ticket 3

Ticket 3 will build on this structure by introducing question bank entities and the first quiz-start flow tied to topics.
