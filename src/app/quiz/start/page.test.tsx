import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { catalogOf } from '@/server/quiz/test-support';
import { cookieJar, Redirected } from '@/test/next-mocks';
import { signIn as signInTo } from '@/test/sign-in';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
// The form is a client component that navigates with the router; the page itself only redirects.
vi.mock('next/navigation', async () => ({
    ...(await import('@/test/next-mocks')).nextNavigationMock(),
    useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('../actions', () => ({ startQuiz: vi.fn() }));
vi.mock('@/components/app-shell/app-shell', async () => (await import('@/test/app-shell-mock')).appShellMock());

let auth: AuthDeps = createTestAuthDeps();
let catalog: Catalog = catalogOf([1, 1, 1, 1]);
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: (): Catalog => catalog }));

const { default: QuizStartPage } = await import('./page');

type SearchParams = Record<string, string | string[] | undefined>;

const signIn = (): Promise<string> => signInTo(auth);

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

    it('is the page of the signed-in user, in the shell with this page marked in the sidebar', async () => {
        await signIn();

        render(await openPage());

        const shell = screen.getByTestId('app-shell');
        expect(shell).toHaveTextContent('Page of Ada Lovelace');
        expect(shell).toHaveAttribute('data-current-path', '/quiz/start');
        expect(screen.queryByRole('link', { name: /back to/i })).not.toBeInTheDocument();
    });

    it('opens the topic quiz of the topic asked for in the address, as the topic page links to it', async () => {
        await signIn();

        render(await openPage({ mode: 'topic', topic: 'security-topic' }));

        expect(screen.getByLabelText('Mode')).toHaveValue('topic');
        expect(screen.getByLabelText('Topic')).toHaveValue('security-topic');
    });

    it('follows the address when it changes while the page stays open, as a sidebar link does', async () => {
        await signIn();
        const { rerender } = render(await openPage({ mode: 'exam' }));
        expect(screen.getByLabelText('Mode')).toHaveValue('exam');

        // The sidebar's link to the plain address: the same page, new search parameters.
        rerender(await openPage({}));

        expect(screen.getByLabelText('Mode')).toHaveValue('topic');
    });

    it('opens the mode asked for in the address', async () => {
        await signIn();

        render(await openPage({ mode: 'exam' }));

        expect(screen.getByLabelText('Mode')).toHaveValue('exam');
        expect(screen.getByLabelText('Question limit')).toHaveValue(65);
    });
});
