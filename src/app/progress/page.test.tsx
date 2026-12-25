import { render, screen } from '@testing-library/react';
import type { JSX, ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { cookieJar, Redirected } from '@/test/next-mocks';
import { signIn as signInTo } from '@/test/sign-in';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());
vi.mock('@/components/app-shell/app-shell', async () => (await import('@/test/app-shell-mock')).appShellMock());

let auth: AuthDeps = createTestAuthDeps();
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
// The panel is an async Server Component, which only the server can render. Its own tests cover what it shows; here
// it shows what the page asked it for.
vi.mock('@/components/progress-panel', () => ({
    ProgressPanel: ({ userId, filters }: { userId: string; filters: unknown }): JSX.Element => (
        <p data-testid="panel">{JSON.stringify({ userId, filters })}</p>
    ),
}));

const { default: ProgressPage } = await import('./page');

type SearchParams = Record<string, string | string[] | undefined>;

const signIn = (): Promise<string> => signInTo(auth);

const openPage = (searchParams: SearchParams = {}): Promise<ReactElement> =>
    ProgressPage({ searchParams: Promise.resolve(searchParams) });

const showPage = async (searchParams: SearchParams = {}): Promise<void> => {
    render(await openPage(searchParams));
};

// What the filters the panel was given were.
const panelFilters = (): unknown => JSON.parse(screen.getByTestId('panel').textContent) as unknown;

beforeEach(() => {
    auth = createTestAuthDeps();
    cookieJar.reset();
});

describe('the progress page', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(openPage()).rejects.toEqual(new Redirected('/auth/login'));
    });

    it('is the page of the signed-in user, in the shell with this page marked in the sidebar', async () => {
        await signIn();

        await showPage();

        const shell = screen.getByTestId('app-shell');
        expect(shell).toHaveTextContent('Page of Ada Lovelace');
        expect(shell).toHaveAttribute('data-current-path', '/progress');
        expect(screen.queryByRole('link', { name: /back to/i })).not.toBeInTheDocument();
    });

    describe('with no filters', () => {
        it('shows the progress of the signed-in user, over all modes and the latest ten attempts', async () => {
            const userId = await signIn();

            await showPage();

            expect(panelFilters()).toEqual({ userId, filters: { recentLimit: 10 } });
            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
            expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveValue('');
            expect(screen.getByRole('spinbutton', { name: 'Recent attempts' })).toHaveValue(10);
        });
    });

    describe('the filter form', () => {
        it('is a plain GET form to this page, so it works without JavaScript', async () => {
            await signIn();

            await showPage();

            const form = screen.getByRole('combobox', { name: 'Mode' }).closest('form');
            expect(form).toHaveAttribute('method', 'get');
            expect(form).toHaveAttribute('action', '/progress');
            expect(screen.getByRole('button', { name: 'Apply filters' })).toHaveAttribute('type', 'submit');
            expect(screen.getByRole('link', { name: 'Reset' })).toHaveAttribute('href', '/progress');
        });

        it('has a labelled control for every filter, and says that the days are UTC days', async () => {
            await signIn();

            await showPage();

            expect(screen.getByLabelText('From (UTC)')).toHaveAttribute('type', 'date');
            expect(screen.getByLabelText('To (UTC)')).toHaveAttribute('type', 'date');
            expect(screen.getByLabelText('Mode')).toBeInTheDocument();
            expect(screen.getByLabelText('Recent attempts')).toHaveAttribute('min', '1');
            expect(screen.getByLabelText('Recent attempts')).toHaveAttribute('max', '50');
        });

        it('shows the filters from the address, and gives them to the panel', async () => {
            const userId = await signIn();

            await showPage({ mode: 'exam', from: '2026-12-01', to: '2026-12-24', recentLimit: '7' });

            expect(screen.getByLabelText('Mode')).toHaveValue('exam');
            expect(screen.getByLabelText('From (UTC)')).toHaveValue('2026-12-01');
            expect(screen.getByLabelText('To (UTC)')).toHaveValue('2026-12-24');
            expect(screen.getByLabelText('Recent attempts')).toHaveValue(7);
            expect(panelFilters()).toEqual({
                userId,
                filters: { mode: 'exam', from: '2026-12-01', to: '2026-12-24', recentLimit: 7 },
            });
        });

        it('treats the blank fields a submitted form sends as no filter', async () => {
            await signIn();

            await showPage({ mode: '', from: '', to: '', recentLimit: '' });

            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
            expect(screen.getByTestId('panel')).toBeInTheDocument();
        });
    });

    describe('with an invalid filter', () => {
        it('says which filter is invalid next to it, and shows no results instead of unfiltered ones', async () => {
            await signIn();

            await showPage({ mode: 'daily', recentLimit: '99' });

            const mode = screen.getByLabelText('Mode');
            const recentLimit = screen.getByLabelText('Recent attempts');
            expect(mode).toHaveAttribute('aria-invalid', 'true');
            expect(mode).toHaveAccessibleDescription('Choose topic, mixed or exam.');
            expect(recentLimit).toHaveAttribute('aria-invalid', 'true');
            expect(recentLimit).toHaveAccessibleDescription('Use a whole number from 1 to 50.');
            expect(recentLimit).toHaveValue(99);
            // The filters that are fine are not marked.
            expect(screen.getByLabelText('From (UTC)')).not.toHaveAttribute('aria-invalid');
            expect(screen.getByRole('alert')).toHaveTextContent('Some filters are not valid');
            expect(screen.queryByTestId('panel')).not.toBeInTheDocument();
        });

        it.each([
            ['an impossible date', { from: '2026-02-30' }, 'From (UTC)'],
            ['a date in the wrong form', { to: '24/12/2026' }, 'To (UTC)'],
            ['a start after the end', { from: '2026-12-25', to: '2026-12-24' }, 'To (UTC)'],
            ['a filter given twice', { mode: ['topic', 'exam'] }, 'Mode'],
        ])('marks the right control for %s', async (_name, searchParams, label) => {
            await signIn();

            await showPage(searchParams);

            expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
            expect(screen.getAllByRole('alert')).toHaveLength(1);
            expect(screen.queryByTestId('panel')).not.toBeInTheDocument();
        });
    });
});
