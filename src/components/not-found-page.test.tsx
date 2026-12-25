import { render, screen } from '@testing-library/react';
import type { ComponentProps, ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { cookieJar, Redirected } from '@/test/next-mocks';
import { signIn } from '@/test/sign-in';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());
vi.mock('@/components/app-shell/app-shell', async () => (await import('@/test/app-shell-mock')).appShellMock());

let auth: AuthDeps = createTestAuthDeps();
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));

const { NotFoundPage } = await import('./not-found-page');
const { default: DomainNotFound } = await import('@/app/study/domain/[domainSlug]/not-found');
const { default: TopicNotFound } = await import('@/app/study/topic/[topicSlug]/not-found');
const { default: AttemptNotFound } = await import('@/app/quiz/attempt/[attemptId]/not-found');

beforeEach(() => {
    auth = createTestAuthDeps();
    cookieJar.reset();
});

// The pages are async Server Components: their element is resolved here the way the server would.
const open = async (page: () => ReactElement<ComponentProps<typeof NotFoundPage>>): Promise<void> => {
    render(await NotFoundPage(page().props));
};

describe('NotFoundPage', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(NotFoundPage({ title: 'Nope', message: 'Gone.' })).rejects.toEqual(new Redirected('/auth/login'));
    });

    it.each([
        ['domain', DomainNotFound, 'Domain not found'],
        ['topic', TopicNotFound, 'Topic not found'],
        ['attempt', AttemptNotFound, 'Quiz attempt not found'],
    ])('shows the %s page in the shell of the signed-in user, with no link of its own', async (_name, page, title) => {
        await signIn(auth);

        await open(page);

        expect(screen.getByTestId('app-shell')).toHaveTextContent('Page of Ada Lovelace');
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });
});
