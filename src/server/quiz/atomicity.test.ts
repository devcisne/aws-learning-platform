import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../db/connection';
import { answerQuestion } from './answer';
import { finishAttempt } from './finish';
import { readAttempt } from './read';
import { startAttempt } from './start';
import {
    catalogOf,
    correctIds,
    createSharedDatabaseFile,
    createTestQuizDeps,
    failureOf,
    fakeClock,
    MINUTE,
    SECOND,
    START,
    storedAttempt,
    storedQuestions,
    USER_ID,
    wrongIds,
} from './test-support';
import type { QuizDeps } from './types';

// Two questions give an exam of 240 seconds, so its deadline is START + 4 minutes. development-0 is a single
// question and development-1 a multi question.
const DEADLINE = START + 4 * MINUTE;

// Everything stored about an attempt, to compare before and after something that must change nothing.
const stateOf = (db: AppDatabase, attemptId: string): unknown => ({
    attempt: storedAttempt(db, attemptId),
    questions: storedQuestions(db, attemptId).toSorted((left, right) => left.position - right.position),
});

const answerOf = (deps: QuizDeps, attemptId: string, questionKey: string, wrong = false) =>
    answerQuestion(deps, USER_ID, {
        attemptId,
        questionKey,
        selectedOptionIds: wrong ? wrongIds(deps.catalog, questionKey) : correctIds(deps.catalog, questionKey),
    });

const finishOf = (deps: QuizDeps, attemptId: string) => finishAttempt(deps, USER_ID, { attemptId });

describe('answer and finish on one connection', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;

    beforeEach(() => {
        clock.set(START);
        deps = createTestQuizDeps({ catalog: catalogOf([2, 0, 0, 0]), now: clock.now });
    });

    it('refuses an answer after the finish and leaves the stored result unchanged', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
        await answerOf(deps, id, 'development-0');
        clock.set(START + MINUTE);
        await finishOf(deps, id);
        const before = stateOf(deps.db, id);

        const failure = await failureOf(answerOf(deps, id, 'development-1'));

        expect(failure.code).toBe('conflict');
        expect(stateOf(deps.db, id)).toEqual(before);
    });

    it('refuses a finish after a finish and leaves the stored result unchanged', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
        clock.set(START + MINUTE);
        await finishOf(deps, id);
        const before = stateOf(deps.db, id);
        clock.set(START + 2 * MINUTE);

        const failure = await failureOf(finishOf(deps, id));

        expect(failure.code).toBe('conflict');
        expect(stateOf(deps.db, id)).toEqual(before);
    });

    it.each(['topic', 'mixed'] as const)(
        'refuses a second answer to the same question of a %s quiz and keeps the first',
        async (mode) => {
            const { id } = await startAttempt(
                deps,
                USER_ID,
                mode === 'topic' ? { mode, topicSlug: 'development-topic' } : { mode },
            );
            await answerOf(deps, id, 'development-0');
            const before = stateOf(deps.db, id);

            const failure = await failureOf(answerOf(deps, id, 'development-0', true));

            expect(failure.code).toBe('conflict');
            expect(stateOf(deps.db, id)).toEqual(before);
        },
    );

    it('refuses an answer past the deadline, stores nothing and leaves the expired result unchanged after it', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        await answerOf(deps, id, 'development-0');
        clock.set(DEADLINE + 6 * SECOND);

        const late = await failureOf(answerOf(deps, id, 'development-1'));
        const expired = stateOf(deps.db, id);
        clock.set(DEADLINE + 10 * MINUTE);
        const changed = await failureOf(answerOf(deps, id, 'development-0', true));
        const finishedAgain = await failureOf(finishOf(deps, id));

        expect([late.code, changed.code, finishedAgain.code]).toEqual(['conflict', 'conflict', 'conflict']);
        expect(storedAttempt(deps.db, id)).toMatchObject({
            status: 'completed',
            finishReason: 'expired',
            finishedAt: DEADLINE,
        });
        expect(storedQuestions(deps.db, id).filter((row) => row.selectedOptionIds !== null)).toHaveLength(1);
        expect(stateOf(deps.db, id)).toEqual(expired);
    });

    it('refuses a finish after an exam was finished past its deadline, and keeps its result', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        await answerOf(deps, id, 'development-0');
        clock.set(DEADLINE + 6 * SECOND);
        const first = await finishOf(deps, id);
        const before = stateOf(deps.db, id);
        clock.set(DEADLINE + 10 * MINUTE);

        const secondFinish = await failureOf(finishOf(deps, id));
        const lateAnswer = await failureOf(answerOf(deps, id, 'development-1'));

        expect(first).toMatchObject({ finishReason: 'expired', finishedAt: DEADLINE });
        expect([secondFinish.code, lateAnswer.code]).toEqual(['conflict', 'conflict']);
        expect(stateOf(deps.db, id)).toEqual(before);
    });

    it('keeps the same result when an expired exam is read repeatedly after the answers were refused', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        await answerOf(deps, id, 'development-0');
        clock.set(DEADLINE + 6 * SECOND);
        await failureOf(answerOf(deps, id, 'development-1'));

        const first = await readAttempt(deps, USER_ID, { attemptId: id });
        const second = await readAttempt(deps, USER_ID, { attemptId: id });

        expect(second).toEqual(first);
        expect(first.result).toMatchObject({ answeredCount: 1, correctCount: 1 });
    });

    it('lets an answer be changed in an exam until it ends', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        await answerOf(deps, id, 'development-0');

        await answerOf(deps, id, 'development-0', true);
        const finished = await finishOf(deps, id);

        expect(finished.result).toMatchObject({ answeredCount: 1, correctCount: 0 });
    });
});

describe('two connections to the same database file', () => {
    let files: ReturnType<typeof createSharedDatabaseFile>;
    let first: QuizDeps;
    let second: QuizDeps;

    beforeEach(() => {
        files = createSharedDatabaseFile();
        first = createTestQuizDeps({ db: files.first, catalog: catalogOf([2, 0, 0, 0]) });
        second = { ...first, db: files.second };
    });

    afterEach(() => {
        files.cleanup();
    });

    it('refuses an answer on one connection once the other has finished the attempt', async () => {
        const { id } = await startAttempt(first, USER_ID, { mode: 'mixed' });
        await finishOf(second, id);
        const before = stateOf(files.first, id);

        const failure = await failureOf(answerOf(first, id, 'development-0'));

        expect(failure.code).toBe('conflict');
        expect(stateOf(files.second, id)).toEqual(before);
    });

    it('refuses a finish on one connection once the other has finished the attempt', async () => {
        const { id } = await startAttempt(first, USER_ID, { mode: 'mixed' });
        await finishOf(first, id);
        const before = stateOf(files.first, id);

        const failure = await failureOf(finishOf(second, id));

        expect(failure.code).toBe('conflict');
        expect(stateOf(files.second, id)).toEqual(before);
    });

    it('lets exactly one of two simultaneous finishes succeed', async () => {
        const { id } = await startAttempt(first, USER_ID, { mode: 'mixed' });

        const outcomes = await Promise.allSettled([finishOf(first, id), finishOf(second, id)]);

        expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
        const [rejected] = outcomes.filter((outcome) => outcome.status === 'rejected');
        expect(rejected?.reason).toMatchObject({ code: 'conflict' });
    });

    it('lets exactly one of two simultaneous answers to a question of a mixed quiz succeed, and keeps its choice', async () => {
        const { id } = await startAttempt(first, USER_ID, { mode: 'mixed' });

        const outcomes = await Promise.allSettled([
            answerOf(first, id, 'development-0'),
            answerOf(second, id, 'development-0', true),
        ]);

        expect(outcomes.map((outcome) => outcome.status)).toEqual(['fulfilled', 'rejected']);
        expect(storedQuestions(files.second, id).find((row) => row.questionKey === 'development-0')).toMatchObject({
            isCorrect: true,
        });
    });

    it('lets an answer and then a finish both succeed, and the result counts the answer', async () => {
        const { id } = await startAttempt(first, USER_ID, { mode: 'mixed' });

        const [answered, finished] = await Promise.allSettled([
            answerOf(first, id, 'development-0'),
            finishOf(second, id),
        ]);

        expect(answered.status).toBe('fulfilled');
        expect(finished.status === 'fulfilled' ? finished.value.result : null).toMatchObject({ correctCount: 1 });
    });

    it('lets a finish and then an answer not both succeed: the answer is refused and stores nothing', async () => {
        const { id } = await startAttempt(first, USER_ID, { mode: 'mixed' });

        const [finished, answered] = await Promise.allSettled([
            finishOf(second, id),
            answerOf(first, id, 'development-0'),
        ]);

        expect(finished.status).toBe('fulfilled');
        expect(answered).toMatchObject({ status: 'rejected', reason: { code: 'conflict' } });
        expect(storedQuestions(files.first, id).every((row) => row.selectedOptionIds === null)).toBe(true);
        expect(finished.status === 'fulfilled' ? finished.value.result : null).toMatchObject({ answeredCount: 0 });
    });

    describe('while the other connection holds the write lock', () => {
        beforeEach(() => {
            // Fail at once instead of waiting for the lock, so the test does not wait either.
            files.first.$client.pragma('busy_timeout = 0');
        });

        it.each(['answer', 'finish'] as const)(
            'takes the lock before checking anything, so a %s is not decided on data that may change',
            async (operation) => {
                const { id } = await startAttempt(first, USER_ID, { mode: 'mixed' });
                await finishOf(second, id);
                const run = (): Promise<unknown> =>
                    operation === 'answer' ? answerOf(first, id, 'development-0') : finishOf(first, id);
                // Without the lock the attempt would be read first and refused as a conflict.
                files.second.$client.exec('BEGIN IMMEDIATE');

                await expect(run()).rejects.toMatchObject({ code: 'SQLITE_BUSY' });

                files.second.$client.exec('ROLLBACK');
                expect((await failureOf(run())).code).toBe('conflict');
            },
        );
    });
});
