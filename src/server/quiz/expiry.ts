import { eq } from 'drizzle-orm';
import { attempts } from '../db/schema';
import type { AttemptRow, Transaction } from './attempt-store';
import type { FinishReason } from './attempt-values';

// Real DVA-C02: 130 minutes for 65 questions.
export const SECONDS_PER_EXAM_QUESTION = 120;

// Absorbs network latency for answers sent in the last moments before the deadline.
export const EXAM_DEADLINE_GRACE_SECONDS = 5;
export const EXAM_DEADLINE_GRACE_MS = EXAM_DEADLINE_GRACE_SECONDS * 1000;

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
