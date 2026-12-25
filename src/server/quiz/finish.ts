import { parseInput } from '../parse-input';
import { toAttemptDto } from './attempt-dto';
import { assertInProgress, inTransaction, loadAttempt, loadOwnedAttempt } from './attempt-store';
import type { AttemptDto } from './dto';
import { completeAttempt } from './expiry';
import { attemptRefSchema } from './schemas';
import type { AttemptDeps } from './types';

// Ends the user's attempt and returns it with its result. An exam that has reached its deadline ends as expired,
// at the deadline, instead of being refused. The check and the write are one immediate transaction, so two
// finishes, or a finish and an answer, cannot both succeed.
export const finishAttempt = async (deps: AttemptDeps, userId: string, input: unknown): Promise<AttemptDto> => {
    const { attemptId } = parseInput(attemptRefSchema, input);
    const now = deps.now();

    const completed = await inTransaction(
        deps.db,
        (tx) => {
            const attempt = loadOwnedAttempt(tx, userId, attemptId);
            assertInProgress(attempt);
            completeAttempt(tx, attempt, now);
            return loadAttempt(tx, userId, attemptId);
        },
        'immediate',
    );
    return toAttemptDto(completed.attempt, completed.rows, now);
};
