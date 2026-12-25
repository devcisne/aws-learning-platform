import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { attemptQuestions } from '../db/schema';
import { answerQuestion } from './answer';
import type { AnswerResultDto, AttemptDto, QuestionDto } from './dto';
import { finishAttempt } from './finish';
import { readAttempt } from './read';
import { startAttempt } from './start';
import { catalogOf, correctIds, createTestQuizDeps, storedQuestions, USER_ID } from './test-support';
import type { QuizDeps } from './types';

type Mode = 'topic' | 'mixed' | 'exam';
const MODES: Mode[] = ['topic', 'mixed', 'exam'];

// What the browser gets is the JSON of a Server Action's result, so that is what is inspected, not the object.
const serialized = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('what reaches the browser', () => {
    let deps: QuizDeps;

    // Three questions of one topic: development-0 single, development-1 multi, development-2 single.
    const allKeys = ['development-0', 'development-1', 'development-2'];

    const begin = (mode: Mode): Promise<AttemptDto> =>
        startAttempt(deps, USER_ID, mode === 'topic' ? { mode, topicSlug: 'development-topic' } : { mode });

    const answer = (attemptId: string, questionKey: string) =>
        answerQuestion(deps, USER_ID, {
            attemptId,
            questionKey,
            selectedOptionIds: correctIds(deps.catalog, questionKey),
        });

    // Exactly the fields of a question that has not been answered, with its options as the catalog has them.
    const expectedQuestion = (key: string, shown: QuestionDto): QuestionDto => {
        const original = deps.catalog.questions.find((candidate) => candidate.key === key);
        if (!original) throw new Error(`No question ${key}`);
        return {
            key,
            prompt: original.prompt,
            questionType: original.questionType,
            difficulty: original.difficulty,
            tags: [...original.tags],
            topic: { slug: 'development-topic', title: 'Development topic' },
            domain: { slug: 'development', title: 'Development' },
            // The order is shuffled, so it is taken from what was shown; the content is checked per option.
            options: shown.options.map(({ id }) => ({
                id,
                content: original.options.find((option) => option.id === id)?.content ?? 'missing',
            })),
        };
    };

    // The stored copies hold the answers, so no text from them may appear, except what the user is allowed to see.
    const secretsOf = (keys: string[]): string[] => keys.map((key) => `Explanation of ${key}`);

    beforeEach(() => {
        deps = createTestQuizDeps({ catalog: catalogOf([3, 0, 0, 0]) });
    });

    describe.each(MODES)('a %s attempt that was just started', (mode) => {
        it('shows every question without correctness or explanation', async () => {
            const attempt = serialized(await begin(mode)) as AttemptDto;
            const text = JSON.stringify(attempt);

            expect(attempt.questions).toHaveLength(3);
            for (const { question, answer: given } of attempt.questions) {
                expect(given).toBeNull();
                expect(question).toEqual(expectedQuestion(question.key, question));
                expect(question.options.every((option) => Object.keys(option).toSorted().join() === 'content,id')).toBe(
                    true,
                );
            }
            expect(attempt.result).toBeNull();
            for (const secret of secretsOf(allKeys)) expect(text).not.toContain(secret);
            expect(text).not.toMatch(/isCorrect|correctOptionIds|explanation/);
        });
    });

    describe.each(['topic', 'mixed'] as const)('a %s attempt in progress', (mode) => {
        it('reveals only the answered question, and nothing of the others', async () => {
            const { id } = await begin(mode);
            await answer(id, 'development-0');

            const attempt = serialized(await readAttempt(deps, USER_ID, { attemptId: id })) as AttemptDto;
            const text = JSON.stringify(attempt);

            for (const { question, answer: given } of attempt.questions) {
                expect(question).toEqual(expectedQuestion(question.key, question));
                if (question.key === 'development-0') {
                    expect(given).toEqual({
                        feedbackWithheld: false,
                        selectedOptionIds: correctIds(deps.catalog, 'development-0'),
                        isCorrect: true,
                        correctOptionIds: correctIds(deps.catalog, 'development-0'),
                        explanation: 'Explanation of development-0',
                    });
                } else {
                    expect(given).toBeNull();
                }
            }
            expect(attempt.result).toBeNull();
            for (const secret of secretsOf(['development-1', 'development-2'])) expect(text).not.toContain(secret);
            expect(text.match(/isCorrect/g)).toHaveLength(1);
            expect(text.match(/correctOptionIds/g)).toHaveLength(1);
        });

        it('reveals the same in the reply to the answer', async () => {
            const { id } = await begin(mode);

            const reply = serialized(await answer(id, 'development-1')) as AnswerResultDto;

            // The correct options come in the order shown to the user, which is shuffled.
            expect(reply.answer).toMatchObject({
                feedbackWithheld: false,
                selectedOptionIds: correctIds(deps.catalog, 'development-1'),
                isCorrect: true,
                explanation: 'Explanation of development-1',
            });
            expect(!reply.answer.feedbackWithheld && reply.answer.correctOptionIds.toSorted()).toEqual(
                correctIds(deps.catalog, 'development-1').toSorted(),
            );
            expect(Object.keys(reply).toSorted()).toEqual(['answer', 'answeredCount', 'questionKey', 'totalQuestions']);
            expect(reply).toMatchObject({ questionKey: 'development-1', answeredCount: 1, totalQuestions: 3 });
        });
    });

    describe('an exam in progress', () => {
        it('shows what was selected and nothing else, for every question', async () => {
            const { id } = await begin('exam');
            await answer(id, 'development-0');
            await answer(id, 'development-1');

            const attempt = serialized(await readAttempt(deps, USER_ID, { attemptId: id })) as AttemptDto;
            const text = JSON.stringify(attempt);

            const selections = new Map(
                attempt.questions.map(({ question, answer: given }) => [question.key, given] as const),
            );
            expect(selections.get('development-0')).toEqual({
                feedbackWithheld: true,
                selectedOptionIds: correctIds(deps.catalog, 'development-0'),
            });
            expect(selections.get('development-1')).toEqual({
                feedbackWithheld: true,
                selectedOptionIds: correctIds(deps.catalog, 'development-1'),
            });
            expect(selections.get('development-2')).toBeNull();
            expect(attempt.result).toBeNull();
            for (const secret of secretsOf(allKeys)) expect(text).not.toContain(secret);
            expect(text).not.toMatch(/isCorrect|correctOptionIds|explanation/);
        });

        it('replies to an answer with the selection and the progress only', async () => {
            const { id } = await begin('exam');

            const reply = serialized(await answer(id, 'development-0'));

            expect(reply).toEqual({
                questionKey: 'development-0',
                answer: { feedbackWithheld: true, selectedOptionIds: correctIds(deps.catalog, 'development-0') },
                answeredCount: 1,
                totalQuestions: 3,
            });
        });

        it('still withholds everything when the stored answer was changed', async () => {
            const { id } = await begin('exam');
            await answer(id, 'development-0');
            await answer(id, 'development-0');

            const text = JSON.stringify(await readAttempt(deps, USER_ID, { attemptId: id }));

            expect(text).not.toMatch(/isCorrect|correctOptionIds|explanation/);
        });
    });

    describe.each(MODES)('a completed %s attempt', (mode) => {
        it('reveals correctness and explanations for every question', async () => {
            const { id } = await begin(mode);
            await answer(id, 'development-0');
            await finishAttempt(deps, USER_ID, { attemptId: id });

            const attempt = serialized(await readAttempt(deps, USER_ID, { attemptId: id })) as AttemptDto;
            const text = JSON.stringify(attempt);

            for (const secret of secretsOf(allKeys)) expect(text).toContain(secret);
            expect(attempt.result?.review.every((entry) => entry.correctOptionIds.length > 0)).toBe(true);
            const answered = attempt.questions.find(({ question }) => question.key === 'development-0')?.answer;
            expect(answered).toMatchObject({ feedbackWithheld: false, isCorrect: true });
        });
    });

    describe('a field that is added to the stored question later', () => {
        it.each(MODES)('does not reach the browser in a %s attempt', async (mode) => {
            const { id } = await begin(mode);
            await answer(id, 'development-0');
            for (const row of storedQuestions(deps.db, id)) {
                // Stands for a newer version of the code having stored more than this one knows about.
                const extended = { ...row.snapshot, hint: 'LEAKED-HINT', source: 'LEAKED-SOURCE' };
                deps.db
                    .update(attemptQuestions)
                    .set({ snapshot: extended })
                    .where(and(eq(attemptQuestions.attemptId, id), eq(attemptQuestions.position, row.position)))
                    .run();
            }

            const text = JSON.stringify(await readAttempt(deps, USER_ID, { attemptId: id }));

            expect(text).not.toContain('LEAKED');
        });
    });
});
