import { render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { catalogOf } from '@/server/quiz/test-support';
import { lessonOf, withLessons } from '@/test/lessons';
import { cookieJar, NotFoundSignal, Redirected } from '@/test/next-mocks';
import { signIn as signInTo } from '@/test/sign-in';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());
vi.mock('@/components/app-shell/app-shell', async () => (await import('@/test/app-shell-mock')).appShellMock());

let auth: AuthDeps = createTestAuthDeps();
let catalog: Catalog = catalogOf([0, 0, 0, 0]);
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: (): Catalog => catalog }));

const { default: TopicPage } = await import('./page');

const signIn = (): Promise<string> => signInTo(auth);

const openPage = (topicSlug: string): Promise<ReactElement> => TopicPage({ params: Promise.resolve({ topicSlug }) });

beforeEach(() => {
    auth = createTestAuthDeps();
    catalog = catalogOf([0, 0, 0, 0]);
    cookieJar.reset();
});

describe('the topic page', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(openPage('security-topic')).rejects.toEqual(new Redirected('/auth/login'));
    });

    it('is the page of the signed-in user, in the shell with this topic marked in the sidebar', async () => {
        await signIn();

        render(await openPage('security-topic'));

        const shell = screen.getByTestId('app-shell');
        expect(shell).toHaveTextContent('Page of Ada Lovelace');
        expect(shell).toHaveAttribute('data-current-path', '/study/topic/security-topic');
        expect(screen.queryByRole('link', { name: /back to/i })).not.toBeInTheDocument();
    });

    it('lists each lesson as a link with its summary and reading time, without its text', async () => {
        await signIn();

        render(await openPage('security-topic'));

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Security topic');
        expect(screen.getByRole('link', { name: 'Lesson' })).toHaveAttribute(
            'href',
            '/study/topic/security-topic/lesson',
        );
        expect(screen.getByText('A lesson.')).toBeInTheDocument();
        expect(screen.getByText('1 min read')).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Part' })).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /AWS docs/ })).not.toBeInTheDocument();
    });

    it('shows several lessons in the order of the structure, not sorted by title or slug', async () => {
        await signIn();
        catalog = withLessons(catalog, [lessonOf('zones', 'Zones'), lessonOf('alpha', 'Alpha')]);

        render(await openPage('security-topic'));

        const links = within(screen.getByRole('list')).getAllByRole('link');
        expect(links.map((link) => link.textContent)).toEqual(['Zones', 'Alpha']);
    });

    it('offers a quiz for the topic that opens the start form preset to it', async () => {
        await signIn();

        render(await openPage('security-topic'));

        expect(screen.getByRole('link', { name: 'Start quiz for this topic' })).toHaveAttribute(
            'href',
            '/quiz/start?mode=topic&topic=security-topic',
        );
    });

    it('says so when the topic has no lessons yet', async () => {
        await signIn();
        catalog = withLessons(catalog, []);

        render(await openPage('security-topic'));

        expect(screen.getByText('No lessons available yet.')).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Security topic');
        expect(screen.getByTestId('app-shell')).toHaveTextContent('Page of Ada Lovelace');
    });

    it('shows the not-found page for a topic that does not exist', async () => {
        await signIn();

        await expect(openPage('no-such-topic')).rejects.toBeInstanceOf(NotFoundSignal);
    });
});
