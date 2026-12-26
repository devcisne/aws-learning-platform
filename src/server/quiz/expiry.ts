import { and, eq, lt, sql } from 'drizzle-orm';
import { attempts } from '../db/schema';
import type { Transaction } from '../db/transaction';
import type { AttemptRow } from './attempt-store';
import type { FinishReason } from './attempt-values';
import type { AttemptDeps } from './types';

// Real DVA-C03: 130 minutes for 65 questions.
export const SECONDS_PER_EXAM_QUESTION = 120;

// Absorbs network latency for answers sent in the last moments before the deadline.
const EXAM_DEADLINE_GRACE_MS = 5000;

// Past the deadline and the grace window. Until then an answer is still accepted.
export const isPastGrace = (attempt: Pick<AttemptRow, 'mode' | 'status' | 'expiresAt'>, now: number): boolean =>
    attempt.status === 'in_progress' &&
    attempt.mode === 'exam' &&
    attempt.expiresAt !== null &&
    now > attempt.expiresAt + EXAM_DEADLINE_GRACE_MS;

export const hasReachedDeadline = <Attempt extends Pick<AttemptRow, 'mode' | 'expiresAt'>>(
    attempt: Attempt,
    now: number,
): attempt is Attempt & { expiresAt: number } =>
    attempt.mode === 'exam' && attempt.expiresAt !== null && now >= attempt.expiresAt;

// The one rule for how an attempt ends. Reaching the deadline ends an exam as expired, at the deadline, even
// inside the grace window (the page finishes the exam when its countdown hits zero). Anything else is the user
// finishing.
export const completeAttempt = (tx: Transaction, attempt: AttemptRow, now: number): void => {
    const ending: { finishReason: FinishReason; finishedAt: number } = hasReachedDeadline(attempt, now)
        ? { finishReason: 'expired', finishedAt: attempt.expiresAt }
        : { finishReason: 'manual', finishedAt: now };
    tx.update(attempts)
        .set({ status: 'completed', ...ending })
        .where(eq(attempts.id, attempt.id))
        .run();
};

// Completes the attempt when it is past the grace window. The caller's transaction makes the decision and the
// write one step. Returns whether it did.
export const completeIfPastGrace = (tx: Transaction, attempt: AttemptRow, now: number): boolean => {
    if (!isPastGrace(attempt, now)) return false;
    completeAttempt(tx, attempt, now);
    return true;
};

// The same rule as `isPastGrace` and `completeAttempt`, for every exam of one user at once: progress and
// recommendations call it first, so an abandoned exam counts as completed. Unanswered questions score as incorrect
// without further work. One statement decides and writes, so it is atomic without a transaction, and an attempt
// finished meanwhile does not match it. The indexed (userId, status) columns narrow the rows.
export const finalizeOverdueExams = async ({ db, now }: AttemptDeps, userId: string): Promise<void> => {
    await Promise.try(() =>
        db
            .update(attempts)
            .set({ status: 'completed', finishReason: 'expired', finishedAt: sql`${attempts.expiresAt}` })
            .where(
                and(
                    eq(attempts.userId, userId),
                    eq(attempts.status, 'in_progress'),
                    eq(attempts.mode, 'exam'),
                    lt(attempts.expiresAt, now() - EXAM_DEADLINE_GRACE_MS),
                ),
            )
            .run(),
    );
};
