import { act, render, screen, within } from '@testing-library/react';
import { use, type JSX, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { catalogOf } from '@/server/quiz/test-support';
import { cookieJar, Redirected } from '@/test/next-mocks';
import { signIn as signInTo } from '@/test/sign-in';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());
vi.mock('@/components/app-shell/app-shell', async () => (await import('@/test/app-shell-mock')).appShellMock());

let auth: AuthDeps = createTestAuthDeps();
let catalog: Catalog = catalogOf([0, 0, 0, 0]);
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: (): Catalog => catalog }));

// The panels are async Server Components, which only the server can render. Their own tests cover what they show;
// here each can be made to work, to wait or to fail, to see what the page does around it.
type PanelBehaviour = 'works' | 'waits' | 'fails';
const panels: { progress: PanelBehaviour; recommendations: PanelBehaviour } = {
    progress: 'works',
    recommendations: 'works',
};

const useBehaviour = (behaviour: PanelBehaviour, text: string): JSX.Element => {
    if (behaviour === 'fails') throw new Error('The database is on fire.');
    if (behaviour === 'waits') use(new Promise<never>(() => undefined));
    return <p>{text}</p>;
};

vi.mock('@/components/progress-panel', () => ({
    ProgressPanel: ({ userId, filters }: { userId: string; filters: { recentLimit: number } }): JSX.Element =>
        useBehaviour(panels.progress, `Progress panel of ${userId}, ${filters.recentLimit} attempts`),
}));
vi.mock('@/components/recommendations-panel', () => ({
    RecommendationsPanel: ({ userId }: { userId: string }): JSX.Element =>
        useBehaviour(panels.recommendations, `Recommendations panel of ${userId}`),
}));

const { default: StudyPage } = await import('./page');

const signIn = (): Promise<string> => signInTo(auth);

const showPage = async (): Promise<void> => {
    const page: ReactElement = await StudyPage();
    // Awaited, so that a panel that waits is reported as waiting rather than as a warning about `act`.
    await act(async () => {
        render(page);
        await Promise.resolve();
    });
};

beforeEach(() => {
    auth = createTestAuthDeps();
    catalog = catalogOf([0, 0, 0, 0]);
    panels.progress = 'works';
    panels.recommendations = 'works';
    cookieJar.reset();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the study page', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(StudyPage()).rejects.toEqual(new Redirected('/auth/login'));
    });

    it('lists the four domains of the exam in order, with their topics and a link to each', async () => {
        await signIn();

        await showPage();

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AWS Certified Developer - Associate');
        expect(screen.getByText('Exam code: dva-c02')).toBeInTheDocument();
        const domains = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
        expect(domains).toEqual(['1. Development', '2. Security', '3. Deployment', '4. Troubleshooting']);
        const links = screen.getAllByRole('link', { name: 'Browse topics →' });
        expect(links.map((link) => link.getAttribute('href'))).toEqual([
            '/study/domain/development',
            '/study/domain/security',
            '/study/domain/deployment',
            '/study/domain/troubleshooting',
        ]);
        expect(screen.getAllByText('1 topic')).toHaveLength(4);
        expect(screen.getByRole('link', { name: 'Open full progress dashboard →' })).toHaveAttribute(
            'href',
            '/progress',
        );
    });

    it('lists the topics of each domain as links to their pages, in the domain they belong to', async () => {
        await signIn();

        await showPage();

        const cards = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.closest('section'));
        expect(
            cards.map((card) =>
                within(card ?? document.body)
                    .getAllByRole('link', { name: /topic$/ })
                    .map((link) => [link.textContent, link.getAttribute('href')]),
            ),
        ).toEqual([
            [['Development topic', '/study/topic/development-topic']],
            [['Security topic', '/study/topic/security-topic']],
            [['Deployment topic', '/study/topic/deployment-topic']],
            [['Troubleshooting topic', '/study/topic/troubleshooting-topic']],
        ]);
    });

    it('is the page of the signed-in user, in the shell with this page marked in the sidebar', async () => {
        await signIn();

        await showPage();

        const shell = screen.getByTestId('app-shell');
        expect(shell).toHaveTextContent('Page of Ada Lovelace');
        expect(shell).toHaveAttribute('data-current-path', '/study');
    });

    it('shows the progress and the recommendations of the signed-in user', async () => {
        const userId = await signIn();

        await showPage();

        expect(screen.getByText(`Progress panel of ${userId}, 5 attempts`)).toBeInTheDocument();
        expect(screen.getByText(`Recommendations panel of ${userId}`)).toBeInTheDocument();
    });

    it('says so when the content has no domains', async () => {
        await signIn();
        catalog = { ...catalog, domains: [] };

        await showPage();

        expect(screen.getByText('No domains available yet.')).toBeInTheDocument();
    });

    describe('while a panel is not ready', () => {
        it('shows its loading label, with the rest of the page and the other panel in place', async () => {
            const userId = await signIn();
            panels.progress = 'waits';

            await showPage();

            expect(screen.getByRole('status')).toHaveTextContent('Loading your progress...');
            expect(screen.getByText(`Recommendations panel of ${userId}`)).toBeInTheDocument();
            expect(screen.getAllByRole('link', { name: 'Browse topics →' })).toHaveLength(4);
        });
    });

    describe('when a panel fails', () => {
        it('shows an error message in its place and leaves the rest of the page usable', async () => {
            const userId = await signIn();
            vi.spyOn(console, 'error').mockImplementation(() => undefined);
            panels.progress = 'fails';

            await showPage();

            expect(screen.getByRole('alert')).toHaveTextContent('We could not load your progress.');
            expect(screen.getByText(`Recommendations panel of ${userId}`)).toBeInTheDocument();
            expect(screen.getAllByRole('link', { name: 'Browse topics →' })).toHaveLength(4);
            expect(screen.getByTestId('app-shell')).toHaveTextContent('Page of Ada Lovelace');
        });

        it('fails the two panels independently', async () => {
            await signIn();
            vi.spyOn(console, 'error').mockImplementation(() => undefined);
            panels.progress = 'fails';
            panels.recommendations = 'fails';

            await showPage();

            const alerts = screen.getAllByRole('alert');
            expect(alerts.map((alert) => within(alert).getByText(/We could not load/).textContent)).toEqual([
                'We could not load your progress.',
                'We could not load your recommendations.',
            ]);
        });
    });
});
