import { render, screen } from '@testing-library/react';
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

const { default: LessonPage, generateMetadata } = await import('./page');

const signIn = (): Promise<string> => signInTo(auth);

const paramsOf = (lessonSlug: string, topicSlug = 'security-topic') => ({
    params: Promise.resolve({ topicSlug, lessonSlug }),
});

const openPage = (lessonSlug: string, topicSlug?: string): Promise<ReactElement> =>
    LessonPage(paramsOf(lessonSlug, topicSlug));

const QUIZ_LINK = 'Start quiz for this topic';

beforeEach(() => {
    auth = createTestAuthDeps();
    catalog = withLessons(catalogOf([0, 0, 0, 0]), [
        lessonOf('zones', 'Zones'),
        lessonOf('alpha', 'Alpha', 'Intro.\n\n## Part\n'),
        lessonOf('middle', 'Middle'),
    ]);
    cookieJar.reset();
});

describe('the lesson page', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(openPage('alpha')).rejects.toEqual(new Redirected('/auth/login'));
    });

    it('is in the shell with the topic marked in the sidebar, and leads back to it', async () => {
        await signIn();

        render(await openPage('alpha'));

        const shell = screen.getByTestId('app-shell');
        expect(shell).toHaveTextContent('Page of Ada Lovelace');
        expect(shell).toHaveAttribute('data-current-path', '/study/topic/security-topic');
        expect(screen.getByRole('link', { name: '← Back to Security topic' })).toHaveAttribute(
            'href',
            '/study/topic/security-topic',
        );
    });

    it('shows one lesson: position, title, summary, body and the AWS documentation', async () => {
        await signIn();

        render(await openPage('alpha'));

        expect(screen.getByText('Lesson 2 of 3')).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Alpha');
        expect(screen.getByText('About Alpha.')).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Part');
        expect(screen.queryByText(/All about/)).not.toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Open AWS docs ↗' })).toHaveAttribute(
            'href',
            'https://docs.aws.amazon.com/alpha',
        );
    });

    it('names and links the previous and next lesson', async () => {
        await signIn();

        render(await openPage('alpha'));

        expect(screen.getByRole('link', { name: 'Previous: Zones' })).toHaveAttribute(
            'href',
            '/study/topic/security-topic/zones',
        );
        expect(screen.getByRole('link', { name: 'Next: Middle' })).toHaveAttribute(
            'href',
            '/study/topic/security-topic/middle',
        );
        expect(screen.queryByRole('link', { name: QUIZ_LINK })).not.toBeInTheDocument();
    });

    it('has no previous link on the first lesson', async () => {
        await signIn();

        render(await openPage('zones'));

        expect(screen.queryByRole('link', { name: /^Previous:/ })).not.toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Next: Alpha' })).toBeInTheDocument();
    });

    it('offers the topic quiz instead of a next link on the last lesson', async () => {
        await signIn();

        render(await openPage('middle'));

        expect(screen.queryByRole('link', { name: /^Next:/ })).not.toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Previous: Alpha' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: QUIZ_LINK })).toHaveAttribute(
            'href',
            '/quiz/start?mode=topic&topic=security-topic',
        );
    });

    it.each([
        ['a lesson the topic does not have', 'no-such-lesson', 'security-topic'],
        ['a topic that does not exist', 'alpha', 'no-such-topic'],
    ])('shows the not-found page for %s', async (_case, lessonSlug, topicSlug) => {
        await signIn();

        await expect(openPage(lessonSlug, topicSlug)).rejects.toBeInstanceOf(NotFoundSignal);
    });

    it('is titled after the lesson, or says that it was not found', async () => {
        await expect(generateMetadata(paramsOf('alpha'))).resolves.toEqual({ title: 'Alpha' });
        await expect(generateMetadata(paramsOf('nope'))).resolves.toEqual({ title: 'Lesson not found' });
    });
});
