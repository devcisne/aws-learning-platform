import { parseInput } from '../parse-input';
import { toAttemptDto } from './attempt-dto';
import { inTransaction } from '../db/transaction';
import { loadAttempt, loadOwnedAttempt, type LoadedAttempt } from './attempt-store';
import type { AttemptDto } from './dto';
import { completeIfPastGrace, isPastGrace } from './expiry';
import { attemptRefSchema } from './schemas';
import type { AttemptDeps } from './types';

// The attempt as the browser may see it, with its result once completed. An exam whose time ran out while nobody
// was looking is completed first, so the caller sees it as such.
export const readAttempt = async (deps: AttemptDeps, userId: string, input: unknown): Promise<AttemptDto> => {
    const { attemptId } = parseInput(attemptRefSchema, input);
    const now = deps.now();
    // The attempt and its questions are read in one transaction, so they are from the same moment. Reading is the
    // common case and takes no write lock.
    const load = (): Promise<LoadedAttempt> =>
        inTransaction(deps.db, (tx) => loadAttempt(tx, userId, attemptId), 'deferred');

    let loaded = await load();
    if (isPastGrace(loaded.attempt, now)) {
        // Decided again inside the write transaction, because another request may have finished it since.
        await inTransaction(
            deps.db,
            (tx) => completeIfPastGrace(tx, loadOwnedAttempt(tx, userId, attemptId), now),
            'immediate',
        );
        loaded = await load();
    }
    return toAttemptDto(loaded.attempt, loaded.rows, now);
};
