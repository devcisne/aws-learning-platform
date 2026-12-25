import { DomainError } from '../errors';
import { parseInput } from '../parse-input';
import { toAttemptDto } from './attempt-dto';
import { inTransaction } from '../db/transaction';
import { assertInProgress, loadAttempt, loadOwnedAttempt } from './attempt-store';
import type { AttemptDto } from './dto';
import { completeAttempt, hasReachedDeadline } from './expiry';
import { finishAttemptSchema } from './schemas';
import type { AttemptDeps } from './types';

// Ends the user's attempt and returns it with its result. An exam that has reached its deadline ends as expired,
// at the deadline, instead of being refused. The check and the write are one transaction, so two finishes, or a
// finish and an answer, cannot both succeed.
// An automatic finish is the page's countdown reaching zero on the device clock, which may be wrong. It is only
// accepted at the deadline; before that it is a conflict that changes nothing, and the page asks for the real time.
export const finishAttempt = async (deps: AttemptDeps, userId: string, input: unknown): Promise<AttemptDto> => {
    const { attemptId, automatic } = parseInput(finishAttemptSchema, input);
    const now = deps.now();

    const completed = await inTransaction(
        deps.db,
        (tx) => {
            const attempt = loadOwnedAttempt(tx, userId, attemptId);
            assertInProgress(attempt);
            if (automatic && !hasReachedDeadline(attempt, now)) {
                throw new DomainError('conflict', 'The time for this exam is not up yet.');
            }
            completeAttempt(tx, attempt, now);
            return loadAttempt(tx, userId, attemptId);
        },
        'immediate',
    );
    return toAttemptDto(completed.attempt, completed.rows, now);
};
