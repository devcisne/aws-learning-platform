import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { catalogOf } from '@/server/quiz/test-support';
import { cookieJar, NotFoundSignal, Redirected } from '@/test/next-mocks';
import { signIn as signInTo } from '@/test/sign-in';
import TopicNotFound from './not-found';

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

    it("shows the topic's lessons with their text and a link to the AWS documentation", async () => {
        await signIn();

        render(await openPage('security-topic'));

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Security topic');
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Lesson');
        expect(screen.getByText('A lesson.')).toBeInTheDocument();
        // The body is rendered as Markdown: this one has a level-2 heading, shown as an h3 under the lesson's h2.
        expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Part');
        expect(screen.getByRole('link', { name: 'Open AWS docs ↗' })).toHaveAttribute(
            'href',
            'https://docs.aws.amazon.com/lesson',
        );
    });

    it('shows several lessons in the order of the structure, not sorted by title or slug', async () => {
        await signIn();
        const complete = catalog;
        const lessonOf = (slug: string, title: string) => ({
            slug,
            title,
            summary: `About ${title}.`,
            awsDocsUrl: `https://docs.aws.amazon.com/${slug}`,
            body: `All about ${title}.\n`,
        });
        catalog = {
            ...complete,
            topicBySlug: (slug) => {
                const topic = complete.topicBySlug(slug);
                return (
                    topic && {
                        ...topic,
                        lessons: [lessonOf('zones', 'Zones'), lessonOf('alpha', 'Alpha'), lessonOf('middle', 'Middle')],
                    }
                );
            },
        };

        render(await openPage('security-topic'));

        expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
            'Zones',
            'Alpha',
            'Middle',
        ]);
        expect(
            screen.getAllByRole('link', { name: 'Open AWS docs ↗' }).map((link) => link.getAttribute('href')),
        ).toEqual([
            'https://docs.aws.amazon.com/zones',
            'https://docs.aws.amazon.com/alpha',
            'https://docs.aws.amazon.com/middle',
        ]);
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
        const complete = catalog;
        catalog = {
            ...complete,
            topicBySlug: (slug) => {
                const topic = complete.topicBySlug(slug);
                return topic && { ...topic, lessons: [] };
            },
        };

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

describe('the topic not-found page', () => {
    it('says the topic does not exist and leads back to the study page', () => {
        render(<TopicNotFound />);

        expect(screen.getByRole('heading', { name: 'Topic not found' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '← Back to study' })).toHaveAttribute('href', '/study');
    });
});
