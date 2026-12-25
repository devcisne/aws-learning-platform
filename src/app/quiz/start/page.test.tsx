import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from '@/server/auth/register';
import { createTestAuthDeps, validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { catalogOf } from '@/server/quiz/test-support';
import { cookieJar, Redirected } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
// The form is a client component that navigates with the router; the page itself only redirects.
vi.mock('next/navigation', async () => ({
    ...(await import('@/test/next-mocks')).nextNavigationMock(),
    useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('../actions', () => ({ startQuiz: vi.fn() }));

let auth: AuthDeps = createTestAuthDeps();
let catalog: Catalog = catalogOf([1, 1, 1, 1]);
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: (): Catalog => catalog }));

const { default: QuizStartPage } = await import('./page');

type SearchParams = Record<string, string | string[] | undefined>;

const signIn = async (): Promise<void> => {
    const { session } = await register({ ...auth, allowSignup: true }, validRegistration);
    cookieJar.values.set('session', session.token);
};

const openPage = (searchParams: SearchParams = {}): Promise<ReactElement> =>
    QuizStartPage({ searchParams: Promise.resolve(searchParams) });

beforeEach(() => {
    auth = createTestAuthDeps();
    catalog = catalogOf([1, 1, 1, 1]);
    cookieJar.reset();
});

describe('the quiz start page', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(openPage()).rejects.toEqual(new Redirected('/auth/login'));
    });

    it('shows who is signed in, with a way to log out', async () => {
        await signIn();

        render(await openPage());

        expect(screen.getByText('Signed in as Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
    });

    it('opens the topic quiz of the topic asked for in the address, as the topic page links to it', async () => {
        await signIn();

        render(await openPage({ mode: 'topic', topic: 'security-topic' }));

        expect(screen.getByLabelText('Mode')).toHaveValue('topic');
        expect(screen.getByLabelText('Topic')).toHaveValue('security-topic');
    });

    it('opens the mode asked for in the address', async () => {
        await signIn();

        render(await openPage({ mode: 'exam' }));

        expect(screen.getByLabelText('Mode')).toHaveValue('exam');
        expect(screen.getByLabelText('Question limit')).toHaveValue(65);
    });
});
