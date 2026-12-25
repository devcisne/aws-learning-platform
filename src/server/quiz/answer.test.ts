import { beforeEach, describe, expect, it } from 'vitest';
import { answerQuestion } from './answer';
import type { AttemptDto } from './dto';
import { finishAttempt } from './finish';
import { startAttempt } from './start';
import {
    catalogOf,
    correctIds,
    createTestQuizDeps,
    failureOf,
    fakeClock,
    MINUTE,
    OTHER_USER_ID,
    SECOND,
    START,
    storedAttempt,
    storedQuestions,
    USER_ID,
    wrongIds,
} from './test-support';
import type { QuizDeps } from './types';

// Two questions, so an exam lasts 240 seconds and its deadline is four minutes after the start.
const DEADLINE = START + 4 * MINUTE;

describe('answerQuestion', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;
    // development-0 is a single question and development-1 a multi question.
    const keys = ['development-0', 'development-1'] as const;

    const begin = (mode: 'exam' | 'mixed' | 'topic'): Promise<AttemptDto> =>
        startAttempt(deps, USER_ID, mode === 'topic' ? { mode, topicSlug: 'development-topic' } : { mode });

    const answer = (attemptId: string, questionKey: string, selectedOptionIds: string[], userId = USER_ID) =>
        answerQuestion(deps, userId, { attemptId, questionKey, selectedOptionIds });

    const stored = (attemptId: string, questionKey: string) => {
        const row = storedQuestions(deps.db, attemptId).find((candidate) => candidate.questionKey === questionKey);
        if (!row) throw new Error(`No stored question ${questionKey}`);
        return row;
    };

    const correct = (questionKey: string): string[] => correctIds(deps.catalog, questionKey);
    const wrong = (questionKey: string): string[] => wrongIds(deps.catalog, questionKey);

    beforeEach(() => {
        clock.set(START);
        deps = createTestQuizDeps({ catalog: catalogOf([2, 0, 0, 0]), now: clock.now });
    });

    describe('exam attempts', () => {
        it('withholds correctness, correct options, and explanation', async () => {
            const attempt = await begin('exam');
            clock.set(START + MINUTE);
            const selected = correctIds(deps.catalog, 'development-0');

            const result = await answer(attempt.id, 'development-0', selected);

            expect(result).toEqual({
                questionKey: 'development-0',
                answer: { feedbackWithheld: true, selectedOptionIds: selected },
                answeredCount: 1,
                totalQuestions: 2,
            });
            expect(JSON.stringify(result)).not.toMatch(/correct|explanation/i);
            expect(stored(attempt.id, 'development-0')).toMatchObject({
                isCorrect: true,
                selectedOptionIds: selected,
                answeredAt: START + MINUTE,
            });
        });

        it('replaces a previous answer and re-scores it', async () => {
            const attempt = await begin('exam');
            await answer(attempt.id, 'development-0', correctIds(deps.catalog, 'development-0'));

            const result = await answer(attempt.id, 'development-0', wrongIds(deps.catalog, 'development-0'));

            expect(result.answeredCount).toBe(1);
            expect(stored(attempt.id, 'development-0')).toMatchObject({
                isCorrect: false,
                selectedOptionIds: wrongIds(deps.catalog, 'development-0'),
            });
            const answeredRows = storedQuestions(deps.db, attempt.id).filter((row) => row.selectedOptionIds !== null);
            expect(answeredRows).toHaveLength(1);
        });

        it('still validates the selection count when changing an answer', async () => {
            const attempt = await begin('exam');
            const correct = correctIds(deps.catalog, 'development-1');
            await answer(attempt.id, 'development-1', correct);

            const failure = await failureOf(answer(attempt.id, 'development-1', correct.slice(0, 1)));

            expect(failure.code).toBe('invalid');
            expect(stored(attempt.id, 'development-1')).toMatchObject({ isCorrect: true, selectedOptionIds: correct });
        });

        it('accepts an answer within the grace window', async () => {
            const attempt = await begin('exam');
            clock.set(DEADLINE + 3 * SECOND);

            const result = await answer(attempt.id, 'development-0', correctIds(deps.catalog, 'development-0'));

            expect(result.answeredCount).toBe(1);
            expect(storedAttempt(deps.db, attempt.id).status).toBe('in_progress');
        });

        it('rejects an answer after the grace window and finalizes the attempt', async () => {
            const attempt = await begin('exam');
            clock.set(DEADLINE + 6 * SECOND);

            const failure = await failureOf(answer(attempt.id, 'development-0', correct('development-0')));

            expect(failure.code).toBe('conflict');
            expect(storedAttempt(deps.db, attempt.id)).toMatchObject({
                status: 'completed',
                finishReason: 'expired',
                finishedAt: DEADLINE,
            });
            expect(stored(attempt.id, 'development-0').selectedOptionIds).toBeNull();
        });

        it('lets a changed answer through only while the attempt has time left', async () => {
            const attempt = await begin('exam');
            await answer(attempt.id, 'development-0', correctIds(deps.catalog, 'development-0'));
            clock.set(DEADLINE + 6 * SECOND);

            const failure = await failureOf(answer(attempt.id, 'development-0', wrong('development-0')));

            expect(failure.code).toBe('conflict');
            expect(stored(attempt.id, 'development-0')).toMatchObject({
                isCorrect: true,
                selectedOptionIds: correctIds(deps.catalog, 'development-0'),
            });
        });
    });

    describe('topic and mixed attempts', () => {
        it('returns immediate feedback', async () => {
            const attempt = await begin('mixed');
            const selected = correctIds(deps.catalog, 'development-0');

            const result = await answer(attempt.id, 'development-0', selected);

            expect(result).toEqual({
                questionKey: 'development-0',
                answer: {
                    feedbackWithheld: false,
                    selectedOptionIds: selected,
                    isCorrect: true,
                    correctOptionIds: selected,
                    explanation: 'Explanation of development-0',
                },
                answeredCount: 1,
                totalQuestions: 2,
            });
        });

        it('rejects a duplicate answer as a conflict and keeps the first answer', async () => {
            const attempt = await begin('topic');
            const first = correctIds(deps.catalog, 'development-0');
            await answer(attempt.id, 'development-0', first);

            const failure = await failureOf(answer(attempt.id, 'development-0', wrong('development-0')));

            expect(failure.code).toBe('conflict');
            expect(stored(attempt.id, 'development-0')).toMatchObject({ isCorrect: true, selectedOptionIds: first });
        });
    });

    describe('scoring', () => {
        it('stores a multi-select answer as correct when the selected set exactly matches the correct set', async () => {
            const attempt = await begin('mixed');
            const correct = correctIds(deps.catalog, 'development-1');

            const result = await answer(attempt.id, 'development-1', correct.toReversed());

            expect(result.answer).toMatchObject({ isCorrect: true });
            expect(stored(attempt.id, 'development-1').isCorrect).toBe(true);
        });

        it('stores a partially correct multi-select answer as incorrect', async () => {
            const attempt = await begin('mixed');
            const correct = correctIds(deps.catalog, 'development-1');
            const wrong = wrongIds(deps.catalog, 'development-1', 1);

            const some = await answer(attempt.id, 'development-1', [...correct.slice(0, 1), ...wrong]);

            expect(some.answer).toMatchObject({ isCorrect: false });
            expect(stored(attempt.id, 'development-1').isCorrect).toBe(false);
        });

        it('stores a selection with an extra incorrect option as incorrect', async () => {
            const attempt = await begin('mixed');

            const result = await answer(attempt.id, 'development-1', [
                ...correctIds(deps.catalog, 'development-1'),
                ...wrongIds(deps.catalog, 'development-1', 1),
            ]);

            expect(result.answer).toMatchObject({ isCorrect: false });
        });
    });

    describe('refused answers store nothing', () => {
        it.each([
            ['a single question gets two options', 'development-0', 2],
            ['a single question gets no option', 'development-0', 0],
            ['a multi question gets one option', 'development-1', 1],
        ])('when %s', async (_name, questionKey, count) => {
            const attempt = await begin('mixed');
            const options = [...correctIds(deps.catalog, questionKey), ...wrongIds(deps.catalog, questionKey, 3)];

            const failure = await failureOf(answer(attempt.id, questionKey, options.slice(0, count)));

            expect(failure.code).toBe('invalid');
            expect(storedQuestions(deps.db, attempt.id).every((row) => row.selectedOptionIds === null)).toBe(true);
        });

        it('when an option does not belong to the question', async () => {
            const attempt = await begin('mixed');

            const failure = await failureOf(answer(attempt.id, 'development-0', ['z']));

            expect(failure.code).toBe('invalid');
            expect(stored(attempt.id, 'development-0').selectedOptionIds).toBeNull();
        });

        it('when the same option is selected twice', async () => {
            const attempt = await begin('mixed');
            const [first] = correctIds(deps.catalog, 'development-1');

            const failure = await failureOf(answer(attempt.id, 'development-1', [first ?? '', first ?? '']));

            expect(failure.code).toBe('invalid');
        });

        it('when the question is not part of the attempt', async () => {
            const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed', limit: 1 });
            const outside = keys.find((key) => key !== attempt.questions[0]?.question.key) ?? '';

            const failure = await failureOf(answer(attempt.id, outside, correctIds(deps.catalog, outside)));

            expect(failure.code).toBe('invalid');
            expect(storedQuestions(deps.db, attempt.id).every((row) => row.selectedOptionIds === null)).toBe(true);
        });

        it('when the question does not exist', async () => {
            const attempt = await begin('mixed');

            const failure = await failureOf(answer(attempt.id, 'no-such-question', ['a']));

            expect(failure.code).toBe('invalid');
        });

        it('when the attempt is already completed, as a conflict', async () => {
            const attempt = await begin('mixed');
            await finishAttempt(deps, USER_ID, { attemptId: attempt.id });

            const failure = await failureOf(answer(attempt.id, 'development-0', correct('development-0')));

            expect(failure.code).toBe('conflict');
            expect(stored(attempt.id, 'development-0').selectedOptionIds).toBeNull();
        });
    });

    describe('ownership', () => {
        it("returns not_found for another user's attempt, as for one that does not exist", async () => {
            const attempt = await begin('mixed');
            const selected = correctIds(deps.catalog, 'development-0');

            const other = await failureOf(answer(attempt.id, 'development-0', selected, OTHER_USER_ID));
            const missing = await failureOf(answer('no-such-attempt', 'development-0', selected, OTHER_USER_ID));

            expect(other.code).toBe('not_found');
            expect({ code: other.code, message: other.message }).toEqual({
                code: missing.code,
                message: missing.message,
            });
            expect(stored(attempt.id, 'development-0').selectedOptionIds).toBeNull();
        });
    });
});
