import { act, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIDEBAR_COOKIE } from '@/lib/sidebar-preference';
import { playAttempt, withoutTopic } from '@/server/progress/test-support';
import { catalogOf, createTestQuizDeps, OTHER_USER_ID, USER_ID } from '@/server/quiz/test-support';
import type { QuizDeps } from '@/server/quiz/types';
import { cookieJar } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
// The real action pulls in the server; here the form only has to be there.
vi.mock('@/app/auth/actions', () => ({ logOut: vi.fn() }));

let deps: QuizDeps = createTestQuizDeps();
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: () => deps.catalog }));
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: (): QuizDeps => deps }));

const { AppShell } = await import('./app-shell');

const ADA = { id: USER_ID, name: 'Ada Lovelace', email: 'ada@example.com' };

const showShell = async (currentPath?: string, user = ADA): Promise<void> => {
    const shell: ReactElement = await AppShell({ user, currentPath, children: <h1>The page</h1> });
    // The numbers arrive through a promise, which settles inside `act` so that the test sees the page as it ends up.
    await act(async () => {
        render(shell);
        await Promise.resolve();
    });
};

const sidebar = (): HTMLElement => screen.getByRole('navigation', { name: 'Study navigation' });

const domainGroup = (title: string): HTMLDetailsElement => {
    const details = within(sidebar()).getByText(title).closest('details');
    if (!details) throw new Error(`${title} is not in a <details>.`);
    return details;
};

beforeEach(() => {
    deps = createTestQuizDeps({ catalog: catalogOf([10, 10, 10, 10]) });
    cookieJar.reset();
    document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the page around the content', () => {
    it('puts the content in the main region, and a link that skips to it before everything else', async () => {
        await showShell();

        const main = screen.getByRole('main');
        expect(main).toContainElement(screen.getByRole('heading', { name: 'The page' }));
        const skip = screen.getByRole('link', { name: 'Skip to main content' });
        expect(skip).toHaveAttribute('href', `#${main.id}`);
        expect(document.body.querySelector('a, button')).toBe(skip);
    });

    it('has no bar at the top and no way back to a previous page', async () => {
        await showShell();

        expect(screen.queryByText(/signed in as/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/back to/i)).not.toBeInTheDocument();
    });
});

describe('the sidebar', () => {
    it('has a label, links to the overview, quiz start and progress, and the user to log out', async () => {
        await showShell();

        const links = within(sidebar()).getAllByRole('link');
        expect(links.slice(0, 3).map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
            ['Overview', '/study'],
            ['Quizzes and exams', '/quiz/start'],
            ['Progress', '/progress'],
        ]);
        expect(within(sidebar()).getByText('Ada Lovelace')).toBeInTheDocument();
        expect(within(sidebar()).getByRole('button', { name: 'Log out' }).closest('form')).not.toBeNull();
    });

    it('does not show the email address or anything secret', async () => {
        await showShell();

        expect(document.body.textContent).not.toContain('ada@example.com');
        expect(document.body.innerHTML.toLowerCase()).not.toContain('password');
    });

    it('lists every topic under its exam domain, in the order of the catalog', async () => {
        await showShell();

        const domains = ['Development', 'Security', 'Deployment', 'Troubleshooting'];
        expect(domains.map((title) => domainGroup(title).querySelector('summary')?.textContent)).toEqual(domains);
        expect(
            domains.map((title) =>
                within(domainGroup(title))
                    .getAllByRole('link')
                    .map((link) => [link.textContent, link.getAttribute('href')]),
            ),
        ).toEqual([
            [['Development topic', '/study/topic/development-topic']],
            [['Security topic', '/study/topic/security-topic']],
            [['Deployment topic', '/study/topic/deployment-topic']],
            [['Troubleshooting topic', '/study/topic/troubleshooting-topic']],
        ]);
    });

    it('lists a domain without topics and says there are none yet', async () => {
        deps = { ...deps, catalog: withoutTopic(deps.catalog, 'security-topic') };

        await showShell();

        expect(within(domainGroup('Security')).queryByRole('link')).not.toBeInTheDocument();
        expect(within(domainGroup('Security')).getByText('No topics yet')).toBeInTheDocument();
    });

    it('marks the current topic and nothing else', async () => {
        await showShell('/study/topic/security-topic');

        const current = within(sidebar()).getAllByRole('link', { current: 'page' });
        expect(current.map((link) => link.getAttribute('href'))).toEqual(['/study/topic/security-topic']);
    });

    it.each([
        ['/study', 'Overview'],
        ['/quiz/start', 'Quizzes and exams'],
        ['/progress', 'Progress'],
    ])('marks %s as the current page', async (path, name) => {
        await showShell(path);

        expect(within(sidebar()).getByRole('link', { name, current: 'page' })).toBeInTheDocument();
        expect(within(sidebar()).getAllByRole('link', { current: 'page' })).toHaveLength(1);
    });

    it('marks nothing on a page that is not in it', async () => {
        await showShell('/quiz/attempt/abc');

        expect(within(sidebar()).queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
    });
});

describe('accuracy next to a topic', () => {
    it('shows the share of correct answers, with a text for a screen reader', async () => {
        // 5 of 8 is 62.5, which rounds to 63.
        await playAttempt(deps, USER_ID, { domain: 'development', correct: 5, wrong: 3 });

        await showShell();

        const link = await within(sidebar()).findByRole('link', { name: 'Development topic, 63 percent correct' });
        expect(link).toHaveTextContent('63%');
        // The figure is read once, as the sentence, and not again as "63%".
        expect(within(link).getByText('63%')).toHaveAttribute('aria-hidden', 'true');
    });

    it('shows nothing next to a topic without answers', async () => {
        await playAttempt(deps, USER_ID, { domain: 'development', correct: 1 });

        await showShell();

        await within(sidebar()).findByRole('link', { name: /Development topic.*100 percent/ });
        expect(within(sidebar()).getByRole('link', { name: 'Security topic' })).toHaveTextContent(/^Security topic$/);
    });

    it("never shows another user's answers", async () => {
        await playAttempt(deps, OTHER_USER_ID, { domain: 'development', correct: 4 });
        await playAttempt(deps, USER_ID, { domain: 'security', wrong: 2 });

        await showShell();

        await within(sidebar()).findByRole('link', { name: 'Security topic, 0 percent correct' });
        expect(within(sidebar()).getByRole('link', { name: 'Development topic' })).toHaveTextContent(
            /^Development topic$/,
        );
    });

    it('keeps every link, shows no number and logs the error when the accuracy cannot be computed', async () => {
        await playAttempt(deps, USER_ID, { domain: 'development', correct: 2 });
        deps.db.$client.close();
        const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        await showShell();

        await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
        expect(logged.mock.calls[0]?.[0]).toEqual(expect.stringContaining('accuracy'));
        expect(logged.mock.calls[0]?.[1]).toBeInstanceOf(Error);
        const topics = ['Development', 'Security', 'Deployment', 'Troubleshooting'].map((title) => `${title} topic`);
        for (const name of topics) {
            expect(within(sidebar()).getByRole('link', { name })).toHaveTextContent(new RegExp(`^${name}$`));
        }
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});

describe('what the sidebar cookie says', () => {
    // The server reads the cookie from the request and the browser from the document; it is the same cookie.
    const remember = (value: unknown): void => {
        const text = typeof value === 'string' ? value : JSON.stringify(value);
        cookieJar.values.set(SIDEBAR_COOKIE, text);
        document.cookie = `${SIDEBAR_COOKIE}=${encodeURIComponent(text)}; path=/`;
    };
    const foldedDomains = (): string[] =>
        ['Development', 'Security', 'Deployment', 'Troubleshooting'].filter((title) => !domainGroup(title).open);

    it('shows the sidebar with every domain unfolded when there is no cookie', async () => {
        await showShell();

        expect(screen.getByRole('button', { name: 'Hide sidebar' })).toHaveAttribute('aria-expanded', 'true');
        expect(foldedDomains()).toEqual([]);
    });

    it('hides the sidebar from the first HTML, with the button to show it', async () => {
        // Only the cookie of the request: the server has no document.
        cookieJar.values.set(SIDEBAR_COOKIE, JSON.stringify({ hidden: true, folded: ['security'] }));

        const html = renderToString(await AppShell({ user: ADA, children: <h1>The page</h1> }));

        expect(html).toContain('aria-label="Show sidebar"');
        expect(html).toContain('data-collapsed="true"');
        expect(html).toMatch(/<details>[^]*Security/);
        expect(html.match(/<details open="">/g)).toHaveLength(3);
    });

    it('hides the sidebar in the browser too', async () => {
        remember({ hidden: true, folded: [] });

        await showShell();

        expect(screen.getByRole('button', { name: 'Show sidebar' })).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar().parentElement).toHaveAttribute('data-collapsed', 'true');
    });

    it('folds the domains it names', async () => {
        remember({ hidden: false, folded: ['security', 'troubleshooting'] });

        await showShell();

        expect(foldedDomains()).toEqual(['Security', 'Troubleshooting']);
    });

    it('unfolds the domain of the current topic even if it is folded, and leaves the others as they are', async () => {
        remember({ hidden: false, folded: ['security', 'deployment'] });

        await showShell('/study/topic/security-topic');

        expect(foldedDomains()).toEqual(['Deployment']);
    });

    it.each([
        ['malformed', '{"hidden": tru'],
        ['of the wrong type', { hidden: 'no', folded: 'all' }],
    ])('shows an open sidebar when the cookie is %s', async (_description, value) => {
        remember(value);

        await showShell();

        expect(screen.getByRole('button', { name: 'Hide sidebar' })).toHaveAttribute('aria-expanded', 'true');
        expect(foldedDomains()).toEqual([]);
    });

    it('ignores a folded domain that the catalog does not have', async () => {
        remember({ hidden: false, folded: ['removed-domain', 'security'] });

        await showShell();

        expect(foldedDomains()).toEqual(['Security']);
    });
});
