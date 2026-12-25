import { and, asc, count, eq, isNotNull } from 'drizzle-orm';
import type { AppDatabase } from '../db/connection';
import { attemptQuestions, attempts } from '../db/schema';
import { DomainError } from '../errors';

export type AttemptRow = typeof attempts.$inferSelect;
export type AttemptQuestionRow = typeof attemptQuestions.$inferSelect;
export type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

// Another user's attempt and one that does not exist look the same on purpose.
const ATTEMPT_NOT_FOUND = 'Quiz attempt not found.';

// The driver is synchronous, so the transaction runs to completion in one go and nothing else can interleave on
// this connection. The function is still asynchronous so callers would not change with another driver.
// A failure inside rolls everything back, so work that must persist before an error is reported has to return a
// result instead of throwing.
//   immediate: takes the write lock before the first read, so the checks and the writes that follow them cannot be
//   separated by a write from another connection. Use it whenever the reads decide what is written.
//   deferred: a consistent read, which does not block writers.
export const inTransaction = <Result>(
    db: AppDatabase,
    work: (tx: Transaction) => Result,
    behavior: 'immediate' | 'deferred',
): Promise<Result> => Promise.try(() => db.transaction(work, { behavior }));

export const loadOwnedAttempt = (tx: Transaction, userId: string, attemptId: string): AttemptRow => {
    const attempt = tx
        .select()
        .from(attempts)
        .where(and(eq(attempts.id, attemptId), eq(attempts.userId, userId)))
        .get();
    if (!attempt) throw new DomainError('not_found', ATTEMPT_NOT_FOUND);
    return attempt;
};

export const loadQuestionRows = (tx: Transaction, attemptId: string): AttemptQuestionRow[] =>
    tx
        .select()
        .from(attemptQuestions)
        .where(eq(attemptQuestions.attemptId, attemptId))
        .orderBy(asc(attemptQuestions.position))
        .all();

// A finished attempt, however it ended, can no longer be answered or finished.
export const assertInProgress = (attempt: AttemptRow): void => {
    if (attempt.status === 'completed') throw new DomainError('conflict', 'This quiz attempt is already finished.');
};

export const countAnswered = (tx: Transaction, attemptId: string): number => {
    const progress = tx
        .select({ answeredCount: count() })
        .from(attemptQuestions)
        .where(and(eq(attemptQuestions.attemptId, attemptId), isNotNull(attemptQuestions.answeredAt)))
        .get();
    // An aggregate without GROUP BY always returns exactly one row.
    if (!progress) throw new Error(`Counting the answers of attempt ${attemptId} returned no row.`);
    return progress.answeredCount;
};

export type LoadedAttempt = { attempt: AttemptRow; rows: AttemptQuestionRow[] };

export const loadAttempt = (tx: Transaction, userId: string, attemptId: string): LoadedAttempt => ({
    attempt: loadOwnedAttempt(tx, userId, attemptId),
    rows: loadQuestionRows(tx, attemptId),
});
