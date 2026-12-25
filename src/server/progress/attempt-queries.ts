import { and, eq, gte, inArray, isNotNull, lt, max, sql, type SQL } from 'drizzle-orm';
import { attemptQuestions, attempts } from '../db/schema';
import type { AppDatabase } from '../db/connection';
import type { QuizMode } from '../quiz/attempt-values';
import { finishedAtRange, type ProgressFilters } from './filters';

// The database or a transaction on it: all that is needed here is to select.
type Reader = Pick<AppDatabase, 'select'>;

// Which of the user's completed attempts count.
export type AttemptScope = Partial<Pick<ProgressFilters, 'mode' | 'from' | 'to'>>;

export type CompletedAttempt = { id: string; mode: QuizMode; totalQuestions: number; finishedAt: number };

// One answered question of a completed attempt. An unanswered question has no row here.
export type AnswerRow = {
    attemptId: string;
    domainSlug: string;
    topicSlug: string;
    isCorrect: boolean;
    answeredAt: number;
};

const inScope = (userId: string, scope: AttemptScope): SQL | undefined => {
    const { start, end } = finishedAtRange(scope);
    return and(
        eq(attempts.userId, userId),
        eq(attempts.status, 'completed'),
        scope.mode === undefined ? undefined : eq(attempts.mode, scope.mode),
        start === undefined ? undefined : gte(attempts.finishedAt, start),
        end === undefined ? undefined : lt(attempts.finishedAt, end),
    );
};

// The statements below read only what the aggregation needs, with no loop around them: the number of statements does
// not grow with the number of attempts.

export const loadCompletedAttempts = (reader: Reader, userId: string, scope: AttemptScope): CompletedAttempt[] =>
    reader
        .select({
            id: attempts.id,
            mode: attempts.mode,
            totalQuestions: attempts.totalQuestions,
            finishedAt: attempts.finishedAt,
        })
        .from(attempts)
        .where(inScope(userId, scope))
        .all()
        .map(({ finishedAt, ...attempt }) => {
            // Completing an attempt always sets it; the column is only nullable for attempts in progress.
            if (finishedAt === null) throw new Error(`Completed attempt ${attempt.id} has no finish time.`);
            return { ...attempt, finishedAt };
        });

export const loadAnswers = (reader: Reader, userId: string, scope: AttemptScope): AnswerRow[] =>
    reader
        .select({
            attemptId: attemptQuestions.attemptId,
            domainSlug: attemptQuestions.domainSlug,
            topicSlug: attemptQuestions.topicSlug,
            isCorrect: attemptQuestions.isCorrect,
            // Typed as a number because the WHERE below keeps only rows that have one.
            answeredAt: sql<number>`${attemptQuestions.answeredAt}`,
        })
        .from(attemptQuestions)
        .innerJoin(attempts, eq(attempts.id, attemptQuestions.attemptId))
        .where(and(inScope(userId, scope), isNotNull(attemptQuestions.answeredAt)))
        .all()
        // An answer is stored with its correctness; the column is only nullable for questions not yet answered.
        .map((row) => ({ ...row, isCorrect: row.isCorrect === true }));

// The titles snapshots hold for domains the catalog no longer has, which is all those snapshots are read for. A
// domain's attempts may carry different titles if it was renamed; the one from its latest attempt wins. SQLite
// documents that a bare column next to a single max() takes its value from the row holding the maximum.
export const loadSnapshotDomainTitles = (
    reader: Reader,
    userId: string,
    scope: AttemptScope,
    domainSlugs: readonly string[],
): Map<string, string> =>
    new Map(
        reader
            .select({
                domainSlug: attemptQuestions.domainSlug,
                title: sql<string>`json_extract(${attemptQuestions.snapshot}, '$.domain.title')`,
                latestFinish: max(attempts.finishedAt),
            })
            .from(attemptQuestions)
            .innerJoin(attempts, eq(attempts.id, attemptQuestions.attemptId))
            .where(and(inScope(userId, scope), inArray(attemptQuestions.domainSlug, [...domainSlugs])))
            .groupBy(attemptQuestions.domainSlug)
            .all()
            .map(({ domainSlug, title }) => [domainSlug, title]),
    );
