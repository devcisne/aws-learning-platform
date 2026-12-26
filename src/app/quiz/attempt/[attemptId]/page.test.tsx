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
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: () => quiz.catalog }));

const { default: QuizAttemptPage } = await import('./page');
const { AttemptView } = await import('./attempt-view');
const { QuizAttemptClient } = await import('./quiz-attempt-client');
const { QuizSummary } = await import('./quiz-summary');

const signIn = (): Promise<string> => signInTo(auth);

// What the page returns: the view, which stays in place, and inside it the shell chosen for the attempt. A running
// attempt is the screen with the questions, which brings its own shell; a finished one is the app shell, with the
// summary in it.
type OpenedPage = { view: ReactElement<ViewProps>; inside: ReactElement<InsideProps> };
type ViewProps = { running: boolean; children: ReactElement<InsideProps> };
type InsideProps = { attempt?: { id: string; status: string }; user?: { name: string }; children?: ReactElement };

const openPage = async (attemptId: string): Promise<OpenedPage> => {
    // The page is an async component, so it is called as the framework does, and it returns an element.
    const view = (await QuizAttemptPage({ params: Promise.resolve({ attemptId }) })) as ReactElement<ViewProps>;
    return { view, inside: view.props.children };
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

        const { view, inside } = await openPage(started.id);

        // The screen with the questions picks its own shell, so there is no sidebar and no user name around it.
        expect(view.props.running).toBe(true);
        expect(inside.type).toBe(QuizAttemptClient);
        expect(inside.props.attempt).toMatchObject({ id: started.id, status: 'in_progress' });
        expect(inside.props).toMatchObject({ appName: 'DVA-C03 Study' });
    });

    it('hands over the stored result of an attempt that has ended', async () => {
        const userId = await signIn();
        const started = await startAttempt(quiz, userId, { mode: 'mixed', limit: 2 });
        await finishAttempt(quiz, userId, { attemptId: started.id });

        const { view, inside } = await openPage(started.id);

        // The summary, which is rendered on the server, in the shell with the sidebar of the signed-in user, and never
        // the screen with the questions.
        expect(view.props.running).toBe(false);
        expect(inside.type).toBe(AppShell);
        expect(inside.props.user).toMatchObject({ name: 'Ada Lovelace' });
        const summary = inside.props.children;
        expect(summary?.type).toBe(QuizSummary);
        expect(summary?.props).toMatchObject({ attempt: { id: started.id, status: 'completed' } });
    });

    it.each(['topic', 'mixed', 'exam'] as const)(
        'keeps the view around the screen of a running %s attempt',
        async (mode) => {
            const userId = await signIn();
            const started = await startAttempt(quiz, userId, {
                mode,
                topicSlug: mode === 'topic' ? 'development-topic' : undefined,
                limit: 2,
            });

            const { view } = await openPage(started.id);

            expect(view.type).toBe(AttemptView);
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
