import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from '@/server/auth/register';
import { createTestAuthDeps, validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { catalogOf } from '@/server/quiz/test-support';
import { cookieJar, NotFoundSignal, Redirected } from '@/test/next-mocks';
import TopicNotFound from './not-found';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

let auth: AuthDeps = createTestAuthDeps();
let catalog: Catalog = catalogOf([0, 0, 0, 0]);
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: (): Catalog => catalog }));

const { default: TopicPage } = await import('./page');

const signIn = async (): Promise<void> => {
    const { session } = await register({ ...auth, allowSignup: true }, validRegistration);
    cookieJar.values.set('session', session.token);
};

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

    it('shows who is signed in, with a way to log out', async () => {
        await signIn();

        render(await openPage('security-topic'));

        expect(screen.getByText('Signed in as Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
    });

    it("shows the topic's lessons with their text and a link to the AWS documentation", async () => {
        await signIn();

        render(await openPage('security-topic'));

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Security topic');
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Lesson');
        expect(screen.getByText('A lesson.')).toBeInTheDocument();
        // Lessons keep showing their text as it is until Markdown is rendered.
        expect(screen.getByText('# Lesson')).toBeInTheDocument();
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
            body: `# ${title}\n`,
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
        expect(screen.getByText('Signed in as Ada Lovelace')).toBeInTheDocument();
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
