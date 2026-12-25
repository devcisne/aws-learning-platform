// @vitest-environment node
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from '@/server/auth/register';
import { createTestAuthDeps, validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { finishAttempt } from '@/server/quiz/finish';
import { startAttempt } from '@/server/quiz/start';
import { catalogOf, createTestQuizDeps, OTHER_USER_ID } from '@/server/quiz/test-support';
import type { QuizDeps } from '@/server/quiz/types';
import { cookieJar, NotFoundSignal, Redirected } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

let auth: AuthDeps = createTestAuthDeps();
let quiz: QuizDeps = createTestQuizDeps();
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: (): QuizDeps => quiz }));

const { default: QuizAttemptPage } = await import('./page');

const signIn = async (): Promise<string> => {
    const { user, session } = await register({ ...auth, allowSignup: true }, validRegistration);
    cookieJar.values.set('session', session.token);
    return user.id;
};

type PageProps = { attempt: { id: string; status: string }; authBar: ReactElement };

const openPage = (attemptId: string): Promise<ReactElement<PageProps>> =>
    QuizAttemptPage({ params: Promise.resolve({ attemptId }) }) as never;

beforeEach(() => {
    auth = createTestAuthDeps();
    quiz = createTestQuizDeps({ db: auth.db, catalog: catalogOf([2, 0, 0, 0]) });
    cookieJar.reset();
});

describe('the quiz attempt page', () => {
    it('hands the attempt of the signed-in user to the screen', async () => {
        const userId = await signIn();
        const started = await startAttempt(quiz, userId, { mode: 'mixed', limit: 2 });

        const page = await openPage(started.id);

        expect(page.props.attempt).toMatchObject({ id: started.id, status: 'in_progress' });
    });

    it('hands over the stored result of an attempt that has ended', async () => {
        const userId = await signIn();
        const started = await startAttempt(quiz, userId, { mode: 'mixed', limit: 2 });
        await finishAttempt(quiz, userId, { attemptId: started.id });

        const page = await openPage(started.id);

        expect(page.props.attempt).toMatchObject({ id: started.id, status: 'completed' });
    });

    it.each(['running', 'finished'])(
        'hands over the bar that shows who is signed in for a %s attempt',
        async (state) => {
            const userId = await signIn();
            const started = await startAttempt(quiz, userId, { mode: 'mixed', limit: 2 });
            if (state === 'finished') await finishAttempt(quiz, userId, { attemptId: started.id });

            const page = await openPage(started.id);

            const bar = renderToStaticMarkup(page.props.authBar);
            expect(bar).toContain('Signed in as Ada Lovelace');
            expect(bar).toContain('Logout');
            // The user is not handed to the client component: the bar is built on the server, so only its markup is sent.
            expect(page.props).not.toHaveProperty('user');
        },
    );

    it('shows the not-found page for an attempt that does not exist', async () => {
        await signIn();

        await expect(openPage('no-such-attempt')).rejects.toBeInstanceOf(NotFoundSignal);
    });

    it("shows the not-found page, not a refusal, for someone else's attempt", async () => {
        await signIn();
        const theirs = await startAttempt(quiz, OTHER_USER_ID, { mode: 'mixed', limit: 2 });

        await expect(openPage(theirs.id)).rejects.toBeInstanceOf(NotFoundSignal);
    });

    it('sends a visitor without a session to the login page', async () => {
        await expect(openPage('any')).rejects.toEqual(new Redirected('/auth/login'));
    });
});
