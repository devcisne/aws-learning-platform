import { sql, type SQL } from 'drizzle-orm';
import {
    check,
    index,
    integer,
    primaryKey,
    sqliteTable,
    text,
    uniqueIndex,
    type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import type { Question } from '@/server/content/schemas';
import { FINISH_REASONS, QUIZ_MODES } from '@/server/quiz/attempt-values';

export const ATTEMPT_STATUSES = ['in_progress', 'completed'] as const;

// A full copy of a question as it was when the attempt started, so history never depends on current content.
// Options are in the order shown to the user. Topic and domain titles are copied too, because either may be
// renamed or removed later. The domain's `sortOrder` is copied so results can be ordered without the catalog.
export type QuestionSnapshot = Pick<
    Question,
    'key' | 'prompt' | 'questionType' | 'difficulty' | 'tags' | 'explanation' | 'options'
> & {
    topic: { slug: string; title: string };
    domain: { slug: string; title: string; sortOrder: number };
};

// CHECK constraints cannot take bound parameters, so the allowed values are written into the SQL. They come from
// the constants above, never from input.
const isOneOf = (column: AnySQLiteColumn, values: readonly string[]): SQL => {
    const allowed = sql.join(
        values.map((value) => sql.raw(`'${value}'`)),
        sql`, `,
    );
    return sql`${column} in (${allowed})`;
};

// All timestamps are integer milliseconds since the Unix epoch.
export const users = sqliteTable(
    'users',
    {
        id: text('id').primaryKey(),
        email: text('email').notNull(),
        name: text('name').notNull(),
        passwordHash: text('password_hash').notNull(),
        createdAt: integer('created_at').notNull(),
    },
    (table) => [uniqueIndex('users_email_unique').on(table.email)],
);

export const sessions = sqliteTable(
    'sessions',
    {
        // Only the hash of the cookie token is stored, so a leaked database cannot be used to log in.
        tokenHash: text('token_hash').primaryKey(),
        userId: text('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        expiresAt: integer('expires_at').notNull(),
        createdAt: integer('created_at').notNull(),
    },
    (table) => [index('sessions_user_id_index').on(table.userId)],
);

export const attempts = sqliteTable(
    'attempts',
    {
        id: text('id').primaryKey(),
        userId: text('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        mode: text('mode', { enum: QUIZ_MODES }).notNull(),
        // Only set for topic quizzes.
        topicSlug: text('topic_slug'),
        status: text('status', { enum: ATTEMPT_STATUSES }).notNull(),
        totalQuestions: integer('total_questions').notNull(),
        startedAt: integer('started_at').notNull(),
        finishedAt: integer('finished_at'),
        // Only set for exams.
        timeLimitSeconds: integer('time_limit_seconds'),
        expiresAt: integer('expires_at'),
        finishReason: text('finish_reason', { enum: FINISH_REASONS }),
    },
    (table) => [
        index('attempts_user_id_status_index').on(table.userId, table.status),
        check('attempts_mode_check', isOneOf(table.mode, QUIZ_MODES)),
        check('attempts_status_check', isOneOf(table.status, ATTEMPT_STATUSES)),
        // NULL passes a CHECK on its own, which is what an unfinished attempt needs.
        check('attempts_finish_reason_check', isOneOf(table.finishReason, FINISH_REASONS)),
    ],
);

// An answer is part of its question row: there is at most one per question, and it cannot refer to a question
// outside the attempt.
export const attemptQuestions = sqliteTable(
    'attempt_questions',
    {
        attemptId: text('attempt_id')
            .notNull()
            .references(() => attempts.id, { onDelete: 'cascade' }),
        position: integer('position').notNull(),
        questionKey: text('question_key').notNull(),
        topicSlug: text('topic_slug').notNull(),
        domainSlug: text('domain_slug').notNull(),
        snapshot: text('snapshot', { mode: 'json' }).$type<QuestionSnapshot>().notNull(),
        // Both are NULL until the question is answered.
        selectedOptionIds: text('selected_option_ids', { mode: 'json' }).$type<string[]>(),
        isCorrect: integer('is_correct', { mode: 'boolean' }),
        answeredAt: integer('answered_at'),
    },
    (table) => [
        primaryKey({ columns: [table.attemptId, table.position] }),
        uniqueIndex('attempt_questions_attempt_id_question_key_unique').on(table.attemptId, table.questionKey),
    ],
);
