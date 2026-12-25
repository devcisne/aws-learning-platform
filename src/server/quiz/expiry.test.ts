import { beforeEach, describe, expect, it } from 'vitest';
import { finalizeOverdueExams } from './finalize-overdue-exams';
import { finishAttempt } from './finish';
import { readAttempt } from './read';
import { startAttempt } from './start';
import {
    catalogOf,
    createTestQuizDeps,
    fakeClock,
    MINUTE,
    OTHER_USER_ID,
    SECOND,
    START,
    storedAttempt,
    USER_ID,
} from './test-support';
import type { QuizDeps } from './types';

// One question gives a limit of 120 seconds, a deadline at START + 2 minutes and a grace window until + 5 seconds.
const DEADLINE = START + 2 * MINUTE;

describe('expiry', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;

    const read = (attemptId: string) => readAttempt(deps, USER_ID, { attemptId });

    beforeEach(() => {
        clock.set(START);
        deps = createTestQuizDeps({ catalog: catalogOf([1, 0, 0, 0]), now: clock.now });
    });

    describe('when an attempt is read', () => {
        it('leaves an exam attempt alone within the grace window', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(DEADLINE + 4 * SECOND);

            const attempt = await read(id);

            expect(attempt.status).toBe('in_progress');
            expect(storedAttempt(deps.db, id).status).toBe('in_progress');
        });

        it('completes an exam attempt past the grace window as expired at its deadline', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(DEADLINE + 6 * SECOND);

            const attempt = await read(id);

            expect(attempt).toMatchObject({ status: 'completed', finishReason: 'expired', finishedAt: DEADLINE });
            expect(storedAttempt(deps.db, id)).toMatchObject({
                status: 'completed',
                finishReason: 'expired',
                finishedAt: DEADLINE,
            });
        });

        it('completes the attempt once only, so a later read leaves its finish time alone', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(DEADLINE + 6 * SECOND);
            await read(id);
            const stored = storedAttempt(deps.db, id);
            clock.set(DEADLINE + 60 * MINUTE);

            await read(id);

            expect(storedAttempt(deps.db, id)).toEqual(stored);
        });

        it('never finalizes untimed attempts', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
            clock.set(START + 24 * 60 * MINUTE);

            const attempt = await read(id);

            expect(attempt.status).toBe('in_progress');
            expect(storedAttempt(deps.db, id).finishReason).toBeNull();
        });

        it('does not overwrite an attempt that was finished earlier', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(START + MINUTE);
            await finishAttempt(deps, USER_ID, { attemptId: id });
            clock.set(START + 3 * MINUTE);

            const attempt = await read(id);

            expect(attempt).toMatchObject({ finishReason: 'manual', finishedAt: START + MINUTE });
            expect(storedAttempt(deps.db, id)).toMatchObject({ finishReason: 'manual', finishedAt: START + MINUTE });
        });

        it('shows a result with unanswered questions as incorrect after the time ran out while the page was closed', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(DEADLINE + 30 * MINUTE);

            const attempt = await read(id);

            expect(attempt.result).toMatchObject({ answeredCount: 0, correctCount: 0, scorePercent: 0 });
            expect(attempt.result?.review.map((entry) => entry.isCorrect)).toEqual([false]);
        });
    });

    describe('finalizeOverdueExams', () => {
        it("finalizes only the user's expired exam attempts", async () => {
            const expired = await startAttempt(deps, USER_ID, { mode: 'exam' });
            const untimed = await startAttempt(deps, USER_ID, { mode: 'mixed' });
            const otherUsersExpired = await startAttempt(deps, OTHER_USER_ID, { mode: 'exam' });
            clock.set(START + 2 * MINUTE);
            const stillRunning = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(START + 3 * MINUTE);

            await finalizeOverdueExams(deps, USER_ID);

            expect(storedAttempt(deps.db, expired.id)).toMatchObject({
                status: 'completed',
                finishReason: 'expired',
                finishedAt: DEADLINE,
            });
            expect(storedAttempt(deps.db, stillRunning.id).status).toBe('in_progress');
            expect(storedAttempt(deps.db, untimed.id).status).toBe('in_progress');
            expect(storedAttempt(deps.db, otherUsersExpired.id).status).toBe('in_progress');
        });

        it('waits for the grace window like every other path', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });

            clock.set(DEADLINE + 5 * SECOND);
            await finalizeOverdueExams(deps, USER_ID);
            expect(storedAttempt(deps.db, id).status).toBe('in_progress');

            clock.set(DEADLINE + 5 * SECOND + 1);
            await finalizeOverdueExams(deps, USER_ID);
            expect(storedAttempt(deps.db, id).status).toBe('completed');
        });

        it('does not touch an exam finished by the user, and counts an abandoned one as completed', async () => {
            const finished = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(START + MINUTE);
            await finishAttempt(deps, USER_ID, { attemptId: finished.id });
            clock.set(START + MINUTE);
            const abandoned = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(START + 60 * MINUTE);

            await finalizeOverdueExams(deps, USER_ID);

            expect(storedAttempt(deps.db, finished.id)).toMatchObject({
                finishReason: 'manual',
                finishedAt: START + MINUTE,
            });
            expect(storedAttempt(deps.db, abandoned.id)).toMatchObject({
                status: 'completed',
                finishReason: 'expired',
                finishedAt: START + 3 * MINUTE,
            });
        });
    });
});
