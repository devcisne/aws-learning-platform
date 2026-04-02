# AWS Learning Platform — Implementation Plan

> Living document for architecture, delivery scope, and ticket-by-ticket execution.

## 0) Working model and governance

- Development mode: **agentic coding** (assistant implements, developer supervises/audits/architects).
- Planning rule: no ticket starts without clear scope, done criteria, and verification steps.
- Documentation rule: every ticket gets its own `docs/ticket-XX-*.md` record.
- Collaboration framework rule (mandatory for every ticket):
  1. plan first in ticket doc,
  2. split execution into explicit incremental batches (`Batch A`, `Batch B`, ...),
  3. execute one batch at a time,
  4. stop after each batch for explicit review/approval before continuing.
- Safety rule: all environment secrets stay in `.env.local` only; never commit secrets or local DB files.
- Change control: update this file at ticket boundaries (start/end), not mid-ticket unless scope changes.

## 1) MVP Goal (what success looks like)

A user can:
1. Sign up / log in
2. Study DVA-C02 topics in structured modules
3. Take quizzes by topic or full exam simulation
4. See explanations for each answer
5. Track progress and weak areas over time

That’s enough to deliver real value without overbuilding.

---

## 2) MVP Scope (include vs exclude)

### Include (MVP)
- Auth: email/password + JWT
- Exam domains + subtopics (DVA-C02 blueprint)
- Learning content pages (concise theory + key AWS services)
- Question bank (single/multi select)
- Quiz modes:
  - Topic quiz
  - Mixed quiz
  - Timed “exam mode”
- Immediate feedback + detailed explanation
- Progress dashboard:
  - accuracy by domain
  - recent attempts
  - weak topic suggestions

### Exclude (for now)
- No instructors/teachers
- No community/forum
- No AI tutor/chat
- No payments/subscriptions
- No mobile app (web only)

---

## 3) Product Features Breakdown

### A) Study Content
- DVA-C02 -> Domains -> Topics -> Lessons
- Each lesson: summary, key concepts, pitfalls, AWS docs links
- Lightweight markdown-based content is enough initially

### B) Quiz Engine
Each question should have:
- prompt
- 4–6 options
- correct option(s)
- explanation (why correct and why others are wrong)
- difficulty (easy/medium/hard)
- tags (Lambda, DynamoDB, IAM, API Gateway, etc.)
- domain/topic mapping

### C) Practice Modes
- **Topic Practice:** user chooses one topic (e.g., IAM)
- **Mixed Practice:** randomized across all domains
- **Exam Simulation:** 65 questions timed (or smaller first in MVP)

### D) Progress/Analytics
- score history
- per-domain accuracy trend
- “needs review” list for missed tags/topics

---

## 4) Architecture (fits current monorepo)

Current base: **Next.js (web) + NestJS (api) + shared packages**.

### Recommended structure
- `apps/web`: UI, auth screens, dashboard, quiz UI
- `apps/api`: auth, content, questions, attempts, analytics endpoints
- `packages/types`: DTO contracts shared by web/api
- `packages/utils`: shared logic (score helpers, timers, etc.)

### Data layer
- Keep TypeORM
- Start with SQLite for local dev
- Design schema so Postgres migration is easy later

### API style
- REST (simple and enough for MVP)

---

## 5) Core Data Model (MVP entities)

- `User`
- `Exam` (DVA-C02)
- `Domain`
- `Topic`
- `Lesson`
- `Question`
- `QuestionOption`
- `QuizAttempt`
- `QuizAttemptAnswer`
- `UserTopicProgress`

This model supports learning content + quiz analytics without overcomplexity.

---

## 6) Suggested MVP API surface

- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/me`
- `GET /exam/dva-c02/domains`
- `GET /topics/:id/lessons`
- `GET /questions?topicId=&difficulty=&limit=`
- `POST /quiz-attempts/start`
- `POST /quiz-attempts/:id/answer`
- `POST /quiz-attempts/:id/finish`
- `GET /me/progress`
- `GET /me/recommendations`

---

## 7) Incremental Delivery Plan

### Phase 1 — Foundation
- Auth
- Domain/topic/lesson schema
- Seed script for DVA-C02 structure

Phase 1 deliverable: authenticated user can access protected API, and DVA-C02 structure is queryable.

### Phase 2 — Quiz Core
- Question bank CRUD (seed-based at first)
- Quiz attempt flow + scoring
- Answer explanations

Phase 2 deliverable: user can complete practice sessions and receive scored feedback with explanations.

### Phase 3 — User Progress
- Dashboard with weak domains/topics
- Retry missed questions mode

Phase 3 deliverable: user sees measurable trends and actionable weak-topic recommendations.

### Phase 4 — Exam Simulation
- Timed full mock
- Attempt review + domain breakdown

Phase 4 deliverable: realistic exam rehearsal with post-attempt analysis.

---

## 8) Critical decisions to lock early

1. Auth: JWT-only now (refresh token can be added later)
2. Content format: markdown + DB metadata initially
3. Question authoring: manual JSON/seed first, admin UI later
4. Multi-select scoring: all-or-nothing vs partial credit (decide before rollout)

---

## 9) Ticket roadmap (vertical slices: backend + frontend)

1. [x] **Ticket 1 — Auth foundation (API + DB)**
   - Backend: JWT auth, `/auth/register`, `/auth/login`, `/auth/me`, users cleanup migration
   - Frontend: deferred (kept backend-first for initial foundation)

2. [x] **Ticket 2 — DVA structure browseable end-to-end**
   - Backend: `Exam/Domain/Topic/Lesson` entities + migration + read endpoints
   - Frontend: pages/components to list domains/topics and render lesson content
   - Done when: user can browse DVA-C02 structure from UI using live API

3. [x] **Ticket 3 — Quiz session bootstrap end-to-end**
   - Backend: question model + options + seed data + endpoint to start a quiz
   - Frontend: first quiz screen (topic selection + start)
   - Done when: user can start a quiz from UI and fetch first question set

4. [x] **Ticket 4 — Answer submission + review UX**
   - Backend: answer submission/scoring endpoints + explanations payload
   - Frontend: answer interactions + instant/summary feedback UI
   - Done when: complete quiz flow with score + explanation rendering

5. [x] **Ticket 5 — Progress dashboard v1**
   - Backend: `/me/progress` aggregates and domain/topic performance
   - Frontend: dashboard widgets (recent attempts, per-domain accuracy)
   - Done when: user sees meaningful progress from completed attempts

6. [ ] **Ticket 6 — Recommendations + weak-topic loop**
   - Backend: `/me/recommendations` logic
   - Frontend: “study next” cards + retry-missed flow entry point
   - Done when: user gets actionable next-study suggestions

7. [ ] **Ticket 7 — Timed exam simulation MVP**
   - Backend: exam-mode attempt config (timed/mixed)
   - Frontend: timed attempt UX + completion summary
   - Done when: user can run a timed mock exam and review result breakdown

8. [ ] **Ticket 8 — Content freshness instrumentation**
   - Backend: `source_watch` table + change-check endpoint/job trigger
   - Frontend: minimal internal page showing stale content flags
   - Done when: changed sources are detectable and visible for review

9. [ ] **Ticket 9 — Internal content operations MVP**
   - Backend: internal endpoints for draft generation/publish workflow (stub provider first)
   - Frontend: internal content ops panel (generate/review/publish actions)
   - Done when: solo workflow for maintaining course content is usable

10. [ ] **Ticket 10 — Hardening + portfolio polish**
    - Backend: tests, validation hardening, error contract cleanup
    - Frontend: polish, empty states, loading/error UX, basic accessibility pass
    - Done when: project is demo-ready and interview-ready

---

## 10) Ticket execution template (use for every next ticket)

For each ticket, define:
1. **Scope** (what is included / excluded)
2. **DB impact** (entities, migrations, constraints)
3. **API impact** (routes, DTOs, auth requirements)
4. **UI impact** (screens/components touched)
5. **Validation & errors** (expected error codes and behaviors)
6. **Verification** (build/tests/manual API checks)
7. **Rollback notes** (how to safely revert if needed)
8. **Incremental batches** (`Batch A`, `Batch B`, ...), with clear review gate after each batch

Execution protocol:
- Never merge batches in one step unless explicitly approved.
- After each completed batch, summarize changes + validation and wait for approval.
- Only proceed when approval is given.

---

## 11) Documentation index

- `docs/engineering-playbook.local.md` → coding preferences, architectural guardrails, and decision policy
- `docs/implementation-plan.local.md` → master plan and roadmap
- `docs/ticket-01-auth.md` → completed implementation record for Ticket 1
- `docs/ticket-02-structure.md` → completed implementation record for Ticket 2
- `docs/ticket-03-quiz-bootstrap.md` → completed implementation record for Ticket 3
- `docs/ticket-04-answer-review.md` → completed implementation record for Ticket 4
- `docs/ticket-05-progress-dashboard.md` → completed implementation record for Ticket 5
- `docs/ticket-06-recommendations.md` → planned implementation record for Ticket 6
- `docs/todo-quiz-start-refactor.md` → completed enterprise migration/refactor notes for quiz-start

---

## 12) Current status snapshot

- Current planning target: **Ticket 6 (Recommendations + weak-topic loop)**
- Ticket 6 status: **Planned** (`docs/ticket-06-recommendations.md` created)
- Next execution step: **Ticket 6 Batch A** (DTOs + backend scaffolding)
- Blocking issues: none currently identified
- Review reminder before each commit:
  - `git status --short`
  - `git diff --name-only`
  - ensure no `.env.local`, `.sqlite`, or local docs are tracked
