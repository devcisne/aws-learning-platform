import { and, asc, count, eq, isNotNull } from 'drizzle-orm';
import { attemptQuestions, attempts } from '../db/schema';
import type { Transaction } from '../db/transaction';
import { DomainError } from '../errors';

export type AttemptRow = typeof attempts.$inferSelect;
export type AttemptQuestionRow = typeof attemptQuestions.$inferSelect;

// Another user's attempt and one that does not exist look the same on purpose.
const ATTEMPT_NOT_FOUND = 'Quiz attempt not found.';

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
