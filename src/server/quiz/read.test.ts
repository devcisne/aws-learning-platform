import { beforeEach, describe, expect, it } from 'vitest';
import { answerQuestion } from './answer';
import { finishAttempt } from './finish';
import { readAttempt } from './read';
import { startAttempt } from './start';
import {
    catalogOf,
    correctIds,
    createTestQuizDeps,
    failureOf,
    fakeClock,
    MINUTE,
    OTHER_USER_ID,
    START,
    USER_ID,
} from './test-support';
import type { QuizDeps } from './types';

describe('readAttempt', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;

    const read = (attemptId: string, userId = USER_ID) => readAttempt(deps, userId, { attemptId });
    const answerCorrectly = (attemptId: string, questionKey: string) =>
        answerQuestion(deps, USER_ID, {
            attemptId,
            questionKey,
            selectedOptionIds: correctIds(deps.catalog, questionKey),
        });

    beforeEach(() => {
        clock.set(START + MINUTE);
        // development-0 is a single question and development-1 a multi question. An exam of the two lasts 240
        // seconds, so its deadline is START + 4 minutes.
        deps = createTestQuizDeps({ catalog: catalogOf([2, 0, 0, 0]), now: clock.now });
    });

    it('withholds feedback for an in-progress exam', async () => {
        clock.set(START);
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        clock.set(START + MINUTE);
        await answerCorrectly(id, 'development-0');

        const attempt = await read(id);

        expect(attempt.questions.flatMap(({ answer }) => (answer ? [answer] : []))).toEqual([
            { feedbackWithheld: true, selectedOptionIds: correctIds(deps.catalog, 'development-0') },
        ]);
        expect(attempt.result).toBeNull();
        expect(attempt).toMatchObject({
            status: 'in_progress',
            timeLimitSeconds: 240,
            expiresAt: START + 4 * MINUTE,
            finishReason: null,
            finishedAt: null,
            serverTime: START + MINUTE,
            answeredCount: 1,
            totalQuestions: 2,
        });
    });

    it('reveals feedback and includes the result once an exam is completed', async () => {
        clock.set(START);
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        await answerCorrectly(id, 'development-0');
        clock.set(START + MINUTE);
        await finishAttempt(deps, USER_ID, { attemptId: id });

        const attempt = await read(id);

        const answered = attempt.questions.find(({ question }) => question.key === 'development-0')?.answer;
        expect(answered).toEqual({
            feedbackWithheld: false,
            selectedOptionIds: correctIds(deps.catalog, 'development-0'),
            isCorrect: true,
            correctOptionIds: correctIds(deps.catalog, 'development-0'),
            explanation: 'Explanation of development-0',
        });
        expect(attempt.result).toMatchObject({ correctCount: 1, answeredCount: 1, scorePercent: 50 });
        expect(attempt).toMatchObject({ status: 'completed', finishReason: 'manual' });
    });

    it('shows feedback for in-progress topic attempts', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'topic', topicSlug: 'development-topic' });
        await answerCorrectly(id, 'development-0');

        const attempt = await read(id);

        const answered = attempt.questions.find(({ question }) => question.key === 'development-0')?.answer;
        expect(answered).toMatchObject({ feedbackWithheld: false, isCorrect: true });
        expect(attempt).toMatchObject({ timeLimitSeconds: null, expiresAt: null });
        expect(attempt.result).toBeNull();
    });

    it('finalizes an exam whose deadline passed and returns its result', async () => {
        clock.set(START);
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        clock.set(START + 60 * MINUTE);

        const attempt = await read(id);

        expect(attempt).toMatchObject({ status: 'completed', finishReason: 'expired', finishedAt: START + 4 * MINUTE });
        expect(attempt.result).toMatchObject({ scorePercent: 0, answeredCount: 0 });
    });

    it("returns not_found for another user's attempt, as for one that does not exist", async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });

        const other = await failureOf(read(id, OTHER_USER_ID));
        const missing = await failureOf(read('no-such-attempt', OTHER_USER_ID));

        expect(other.code).toBe('not_found');
        expect({ code: other.code, message: other.message }).toEqual({ code: missing.code, message: missing.message });
    });

    it('shows the result of a completed attempt', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
        await answerCorrectly(id, 'development-0');
        await finishAttempt(deps, USER_ID, { attemptId: id });

        const attempt = await read(id);

        expect(attempt.status).toBe('completed');
        expect(attempt.result?.domainBreakdown).toHaveLength(1);
        expect(attempt.result?.review).toHaveLength(2);
    });

    it('has no result while the attempt is in progress', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });

        expect((await read(id)).result).toBeNull();
    });

    describe('after the questions change in the bank', () => {
        const edited = catalogOf([2, 0, 0, 0], (question) => ({
            ...question,
            prompt: 'Edited prompt',
            explanation: 'Edited explanation',
            options: question.options.map((option) => ({ ...option, isCorrect: !option.isCorrect })),
        }));
        const emptied = catalogOf([0, 0, 0, 0]);

        it('keeps the review and score of a finished attempt when a question is edited', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
            await answerCorrectly(id, 'development-0');
            await finishAttempt(deps, USER_ID, { attemptId: id });
            const before = await read(id);

            const later: QuizDeps = { ...deps, catalog: edited };
            const after = await readAttempt(later, USER_ID, { attemptId: id });

            expect(after).toEqual(before);
            expect(after.result?.scorePercent).toBe(50);
            expect(JSON.stringify(after)).not.toContain('Edited');
        });

        it('lets an attempt in progress be answered, scored and reviewed when a question is removed', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
            const later: QuizDeps = { ...deps, catalog: emptied };

            const reply = await answerQuestion(later, USER_ID, {
                attemptId: id,
                questionKey: 'development-0',
                selectedOptionIds: correctIds(deps.catalog, 'development-0'),
            });
            const finished = await finishAttempt(later, USER_ID, { attemptId: id });
            const reread = await readAttempt(later, USER_ID, { attemptId: id });

            expect(reply.answer).toMatchObject({ isCorrect: true });
            expect(finished.result).toMatchObject({ correctCount: 1, scorePercent: 50 });
            expect(reread.result?.review.map((entry) => entry.explanation).toSorted()).toEqual([
                'Explanation of development-0',
                'Explanation of development-1',
            ]);
        });
    });
});
