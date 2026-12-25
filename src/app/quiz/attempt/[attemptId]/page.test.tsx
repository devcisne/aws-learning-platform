// @vitest-environment node
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/app-shell/app-shell';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { finishAttempt } from '@/server/quiz/finish';
import { startAttempt } from '@/server/quiz/start';
import { catalogOf, createTestQuizDeps, OTHER_USER_ID } from '@/server/quiz/test-support';
import type { QuizDeps } from '@/server/quiz/types';
import { cookieJar, NotFoundSignal, Redirected } from '@/test/next-mocks';
import { signIn as signInTo } from '@/test/sign-in';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

let auth: AuthDeps = createTestAuthDeps();
let quiz: QuizDeps = createTestQuizDeps();
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: (): QuizDeps => quiz }));

const { default: QuizAttemptPage } = await import('./page');
const { QuizAttemptClient } = await import('./quiz-attempt-client');
const { QuizSummary } = await import('./quiz-summary');

const signIn = (): Promise<string> => signInTo(auth);

// What the page puts inside its frame: the view, and in it the screen chosen for the attempt.
type OpenedPage = { frame: ReactElement<FrameProps>; view: ReactElement<ViewProps>; screen: ReactElement<ScreenProps> };
type FrameProps = { user: { name: string }; children: ReactElement<ViewProps> };
type ViewProps = { running: boolean; children: ReactElement<ScreenProps> };
type ScreenProps = { attempt: { id: string; status: string } };

const openPage = async (attemptId: string): Promise<OpenedPage> => {
    // The page is an async component, so it is called as the framework does, and it returns an element.
    const frame = (await QuizAttemptPage({ params: Promise.resolve({ attemptId }) })) as ReactElement<FrameProps>;
    const view = frame.props.children;
    return { frame, view, screen: view.props.children };
};

beforeEach(() => {
    auth = createTestAuthDeps();
    quiz = createTestQuizDeps({ db: auth.db, catalog: catalogOf([2, 0, 0, 0]) });
    cookieJar.reset();
});

describe('the quiz attempt page', () => {
    it('hands the attempt of the signed-in user to the screen', async () => {
        const userId = await signIn();
        const started = await startAttempt(quiz, userId, { mode: 'mixed', limit: 2 });

        const { view, screen } = await openPage(started.id);

        expect(view.props.running).toBe(true);
        expect(screen.type).toBe(QuizAttemptClient);
        expect(screen.props.attempt).toMatchObject({ id: started.id, status: 'in_progress' });
    });

    it('hands over the stored result of an attempt that has ended', async () => {
        const userId = await signIn();
        const started = await startAttempt(quiz, userId, { mode: 'mixed', limit: 2 });
        await finishAttempt(quiz, userId, { attemptId: started.id });

        const { view, screen } = await openPage(started.id);

        // The summary, which is rendered on the server, and never the screen with the questions.
        expect(view.props.running).toBe(false);
        expect(screen.type).toBe(QuizSummary);
        expect(screen.props.attempt).toMatchObject({ id: started.id, status: 'completed' });
    });

    it.each(['running', 'finished'])('puts a %s attempt in the frame of the signed-in user', async (state) => {
        const userId = await signIn();
        const started = await startAttempt(quiz, userId, { mode: 'mixed', limit: 2 });
        if (state === 'finished') await finishAttempt(quiz, userId, { attemptId: started.id });

        const { frame } = await openPage(started.id);

        expect(frame.type).toBe(AppShell);
        expect(frame.props.user).toMatchObject({ name: 'Ada Lovelace' });
    });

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
