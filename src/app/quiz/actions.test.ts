// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from '@/server/auth/register';
import { createTestAuthDeps, validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { readAttempt } from '@/server/quiz/read';
import { catalogOf, correctIds, createTestQuizDeps, storedAttempts } from '@/server/quiz/test-support';
import type { QuizDeps } from '@/server/quiz/types';
import { cookieJar, Redirected } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

// Replaced before each test. The mocks read them only when the deps are asked for.
let auth: AuthDeps = createTestAuthDeps();
let quiz: QuizDeps = createTestQuizDeps();
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: (): QuizDeps => quiz }));

const { finishQuiz, startQuiz, submitAnswer } = await import('./actions');

// Starts a quiz as the signed-in user and returns the id the action redirected to.
const startedAttemptId = async (input: Parameters<typeof startQuiz>[0]): Promise<string> => {
    const redirected = await startQuiz(input).then(
        () => undefined,
        (reason: unknown) => reason,
    );
    if (!(redirected instanceof Redirected)) throw new Error('The quiz did not start.');
    return redirected.path.replace('/quiz/attempt/', '');
};

const signedInUserId = async (): Promise<string> => {
    const { user, session } = await register({ ...auth, allowSignup: true }, validRegistration);
    cookieJar.values.set('session', session.token);
    return user.id;
};

beforeEach(() => {
    auth = createTestAuthDeps();
    // The same database, so an attempt can belong to the user who registered.
    quiz = createTestQuizDeps({ db: auth.db, catalog: catalogOf([2, 0, 0, 0]) });
    cookieJar.reset();
});

describe('startQuiz', () => {
    it('starts the attempt for the signed-in user and ends on its page', async () => {
        const userId = await signedInUserId();

        const attemptId = await startedAttemptId({ mode: 'mixed', limit: 2 });

        const [stored] = storedAttempts(auth.db);
        expect(stored).toMatchObject({ id: attemptId, userId, mode: 'mixed', totalQuestions: 2 });
    });

    it('answers with the reason and stays on the page when the request is refused', async () => {
        await signedInUserId();

        expect(await startQuiz({ mode: 'topic' })).toMatchObject({ ok: false, code: 'invalid' });
        expect(await startQuiz({ mode: 'topic', topicSlug: 'no-such-topic' })).toMatchObject({
            ok: false,
            code: 'not_found',
        });
        expect(storedAttempts(auth.db)).toEqual([]);
    });

    it('does not turn an unexpected error into an answer', async () => {
        await signedInUserId();
        auth.db.$client.close();

        await expect(startQuiz({ mode: 'mixed' })).rejects.toThrow();
    });
});

describe('submitAnswer', () => {
    it('stores the answer of the signed-in user and confirms it', async () => {
        await signedInUserId();
        const attemptId = await startedAttemptId({ mode: 'mixed', limit: 2 });

        const result = await submitAnswer({
            attemptId,
            questionKey: 'development-0',
            selectedOptionIds: correctIds(quiz.catalog, 'development-0'),
        });

        expect(result).toMatchObject({
            ok: true,
            data: { questionKey: 'development-0', answer: { isCorrect: true }, answeredCount: 1 },
        });
    });

    it("answers not_found for another user's attempt, and stores nothing", async () => {
        const ownerId = await signedInUserId();
        const attemptId = await startedAttemptId({ mode: 'mixed', limit: 2 });
        // Someone else signs in.
        const other = await register({ ...auth, allowSignup: true }, { ...validRegistration, email: 'b@example.com' });
        cookieJar.values.set('session', other.session.token);

        const result = await submitAnswer({
            attemptId,
            questionKey: 'development-0',
            selectedOptionIds: correctIds(quiz.catalog, 'development-0'),
        });

        expect(result).toMatchObject({ ok: false, code: 'not_found' });
        expect((await readAttempt(quiz, ownerId, { attemptId })).answeredCount).toBe(0);
    });

    it('answers invalid for a selection that does not fit, and conflict when the quiz is finished', async () => {
        await signedInUserId();
        const attemptId = await startedAttemptId({ mode: 'mixed', limit: 2 });

        expect(
            await submitAnswer({ attemptId, questionKey: 'development-0', selectedOptionIds: ['a', 'b'] }),
        ).toMatchObject({ ok: false, code: 'invalid' });
        await finishQuiz({ attemptId });
        expect(
            await submitAnswer({
                attemptId,
                questionKey: 'development-0',
                selectedOptionIds: correctIds(quiz.catalog, 'development-0'),
            }),
        ).toMatchObject({ ok: false, code: 'conflict' });
    });
});

describe('finishQuiz', () => {
    it('finishes the attempt, and refuses a second finish as a conflict', async () => {
        await signedInUserId();
        const attemptId = await startedAttemptId({ mode: 'mixed', limit: 2 });

        expect(await finishQuiz({ attemptId })).toEqual({ ok: true, data: undefined });
        expect(await finishQuiz({ attemptId })).toMatchObject({ ok: false, code: 'conflict' });

        const [stored] = storedAttempts(auth.db);
        expect(stored).toMatchObject({ status: 'completed', finishReason: 'manual' });
    });

    it('answers not_found for an attempt that does not exist', async () => {
        await signedInUserId();

        expect(await finishQuiz({ attemptId: 'no-such-attempt' })).toMatchObject({ ok: false, code: 'not_found' });
    });
});
