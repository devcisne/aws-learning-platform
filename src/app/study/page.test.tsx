import { act, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import type { Progress, Recommendation, Recommendations } from '@/server/progress/types';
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

// The domain functions have their own tests; here each read can be made to answer, to wait or to fail, to see what the
// page does around it and which user it asks for.
const getProgress = vi.fn<(deps: unknown, userId: string, filters: unknown) => Promise<Progress>>();
const getRecommendations = vi.fn<(deps: unknown, userId: string) => Promise<Recommendations>>();
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: (): object => ({}) }));
vi.mock('@/server/progress/progress', () => ({
    getProgress: (deps: unknown, userId: string, filters: unknown): Promise<Progress> =>
        getProgress(deps, userId, filters),
}));
vi.mock('@/server/progress/recommendations', () => ({
    getRecommendations: (deps: unknown, userId: string): Promise<Recommendations> => getRecommendations(deps, userId),
}));

const { default: StudyPage } = await import('./page');

const signIn = (): Promise<string> => signInTo(auth);

const NEVER = new Promise<never>(() => undefined);

const progressOf = (overrides: Partial<Progress> = {}): Progress => ({
    summary: { attemptsCompleted: 0, questionsAnswered: 0, correctAnswers: 0, accuracyPercent: 0 },
    recentAttempts: [],
    domainPerformance: [],
    ...overrides,
});

const recommendation = (slug: string, title: string): Recommendation => ({
    topicSlug: slug,
    topicTitle: title,
    domainSlug: 'security',
    domainTitle: 'Security',
    priorityScore: 87,
    confidence: 'high',
    rationale: `${title} is where you lose the most points.`,
    stats: { answeredCount: 9, correctCount: 3, accuracyPercent: 33, lastAnsweredAt: 0, daysSinceLastAttempt: 2 },
    actions: { reviewTopicHref: `/study/topic/${slug}`, retryQuizHref: `/quiz/start?mode=topic&topic=${slug}` },
});

const recommendationsOf = (...list: Recommendation[]): Recommendations => ({
    generatedAt: 0,
    summary: {
        consideredTopics: list.length,
        returnedTopics: list.length,
        filtering: { mode: undefined, minAnswered: 3, limit: 5 },
    },
    recommendations: list,
});

const showPage = async (): Promise<void> => {
    const page: ReactElement = await StudyPage();
    // Awaited, so that a part that waits is reported as waiting rather than as a warning about `act`.
    await act(async () => {
        render(page);
        await Promise.resolve();
    });
};

beforeEach(() => {
    auth = createTestAuthDeps();
    catalog = catalogOf([0, 0, 0, 0]);
    getProgress.mockResolvedValue(progressOf());
    getRecommendations.mockResolvedValue(recommendationsOf());
    cookieJar.reset();
});

afterEach(() => {
    vi.restoreAllMocks();
    getProgress.mockReset();
    getRecommendations.mockReset();
});

const fail = (): void => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
};

describe('the study page', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(StudyPage()).rejects.toEqual(new Redirected('/auth/login'));
        expect(getProgress).not.toHaveBeenCalled();
        expect(getRecommendations).not.toHaveBeenCalled();
    });

    it('is the page of the signed-in user, in the shell with this page marked in the sidebar', async () => {
        await signIn();

        await showPage();

        const shell = screen.getByTestId('app-shell');
        expect(shell).toHaveTextContent('Page of Ada Lovelace');
        expect(shell).toHaveAttribute('data-current-path', '/study');
    });

    it('names the exam, then shows the next step, the domains and the recent attempts, in that order', async () => {
        await signIn();

        await showPage();

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AWS Certified Developer - Associate');
        expect(screen.getByText('Exam code: DVA-C02')).toBeInTheDocument();
        expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
            'Start with a short quiz',
            'Domains',
            'Recent attempts',
        ]);
    });

    it('reads the progress once, for the signed-in user, for both the domains and the attempts', async () => {
        const userId = await signIn();

        await showPage();

        expect(getProgress).toHaveBeenCalledOnce();
        expect(getProgress).toHaveBeenCalledWith(expect.anything(), userId, { recentLimit: 5 });
        expect(getRecommendations).toHaveBeenCalledOnce();
        expect(getRecommendations).toHaveBeenCalledWith(expect.anything(), userId);
    });

    it('says so when the content has no domains', async () => {
        await signIn();
        catalog = { ...catalog, domains: [] };

        await showPage();

        expect(screen.getByText('No domains available yet.')).toBeInTheDocument();
    });

    describe('for a user with no history', () => {
        it('invites a first quiz or an exam, and shows every domain as not started', async () => {
            await signIn();

            await showPage();

            expect(screen.getByRole('link', { name: 'Start a quiz' })).toHaveAttribute('href', '/quiz/start');
            expect(screen.getByRole('link', { name: 'Take a timed exam' })).toHaveAttribute(
                'href',
                '/quiz/start?mode=exam',
            );
            expect(screen.getAllByText('Not started').filter((text) => !text.hasAttribute('aria-hidden'))).toHaveLength(
                4,
            );
            expect(screen.getByText('No completed attempts yet.')).toBeInTheDocument();
        });
    });

    describe('with history', () => {
        beforeEach(async () => {
            await signIn();
            getRecommendations.mockResolvedValue(
                recommendationsOf(
                    recommendation('iam', 'IAM policies'),
                    recommendation('kms', 'KMS keys'),
                    recommendation('s3', 'S3 access'),
                    recommendation('sqs', 'SQS queues'),
                    recommendation('sns', 'SNS topics'),
                ),
            );
            getProgress.mockResolvedValue(
                progressOf({
                    domainPerformance: [
                        {
                            domainSlug: 'security',
                            domainTitle: 'Security',
                            answeredCount: 8,
                            correctCount: 6,
                            accuracyPercent: 75,
                        },
                    ],
                    recentAttempts: [
                        {
                            attemptId: 'attempt-1',
                            mode: 'mixed',
                            totalQuestions: 2,
                            correctCount: 1,
                            scorePercent: 50,
                            finishedAt: Date.UTC(2026, 11, 24, 15),
                        },
                    ],
                }),
            );
        });

        it('leads with the first recommendation, with a quiz for it and a timed exam', async () => {
            await showPage();

            expect(screen.getByRole('heading', { level: 2, name: 'Next: IAM policies' })).toBeInTheDocument();
            expect(screen.getByText('IAM policies is where you lose the most points.')).toBeInTheDocument();
            expect(screen.getByRole('link', { name: 'Start the quiz' })).toHaveAttribute(
                'href',
                '/quiz/start?mode=topic&topic=iam',
            );
            expect(screen.getByRole('link', { name: 'Take a timed exam' })).toHaveAttribute(
                'href',
                '/quiz/start?mode=exam',
            );
        });

        it('lists the next four recommendations as plain rows, without scores or confidence', async () => {
            await showPage();

            const rows = within(
                screen.getByRole('heading', { level: 3, name: 'After that' }).nextElementSibling as HTMLElement,
            ).getAllByRole('listitem');
            expect(rows.map((row) => within(row).getAllByRole('link')[0]?.textContent)).toEqual([
                'KMS keys',
                'S3 access',
                'SQS queues',
                'SNS topics',
            ]);
            expect(within(rows[0] as HTMLElement).getByRole('link', { name: 'KMS keys' })).toHaveAttribute(
                'href',
                '/study/topic/kms',
            );
            expect(within(rows[0] as HTMLElement).getByRole('link', { name: /Quiz on KMS keys/ })).toHaveAttribute(
                'href',
                '/quiz/start?mode=topic&topic=kms',
            );
            expect(screen.queryByText(/priority/i)).not.toBeInTheDocument();
            expect(screen.queryByText(/confidence/i)).not.toBeInTheDocument();
        });

        it('shows the four domains with their weights and the accuracy of the ones with answers', async () => {
            await showPage();

            const domains = screen
                .getAllByRole('heading', { level: 3 })
                .filter((heading) => heading.querySelector('a'));
            expect(domains.map((heading) => heading.textContent)).toEqual([
                'Development',
                'Security',
                'Deployment',
                'Troubleshooting',
            ]);
            const security = domains[1]?.closest('li');
            expect(within(security as HTMLElement).getByRole('link', { name: 'Security' })).toHaveAttribute(
                'href',
                '/study/domain/security',
            );
            expect(security).toHaveTextContent('75% correct');
            expect(domains[0]?.closest('li')).toHaveTextContent('Not started');
        });

        it('gives each domain its own weight in the exam', async () => {
            await showPage();

            const weights = screen
                .getAllByRole('heading', { level: 3 })
                .filter((heading) => heading.querySelector('a'))
                .map(
                    (heading) =>
                        `${heading.textContent}: ${/\d+% of the exam/.exec(heading.closest('li')?.textContent ?? '')?.[0]}`,
                );
            expect(weights).toEqual([
                'Development: 32% of the exam',
                'Security: 26% of the exam',
                'Deployment: 24% of the exam',
                'Troubleshooting: 18% of the exam',
            ]);
        });

        it('shows at most four further recommendations when more come back', async () => {
            getRecommendations.mockResolvedValue(
                recommendationsOf(
                    recommendation('iam', 'IAM policies'),
                    recommendation('kms', 'KMS keys'),
                    recommendation('s3', 'S3 access'),
                    recommendation('sqs', 'SQS queues'),
                    recommendation('sns', 'SNS topics'),
                    recommendation('ddb', 'DynamoDB tables'),
                ),
            );
            await showPage();

            const rows = within(
                screen.getByRole('heading', { level: 3, name: 'After that' }).nextElementSibling as HTMLElement,
            ).getAllByRole('listitem');
            expect(rows).toHaveLength(4);
            expect(screen.queryByText('DynamoDB tables')).not.toBeInTheDocument();
        });

        it('lists the recent attempts, each linking to its summary', async () => {
            await showPage();

            const link = screen.getByRole('link', { name: /view summary/ });
            expect(link).toHaveAttribute('href', '/quiz/attempt/attempt-1');
            expect(link).toHaveTextContent('mixed · 1/2 · 50%');
        });
    });

    describe('while a part is not ready', () => {
        it('shows the domains and their weights at once, with only the accuracy missing', async () => {
            await signIn();
            getProgress.mockReturnValue(NEVER);

            await showPage();

            expect(screen.getAllByText(/% of the exam/)).toHaveLength(4);
            expect(
                screen.getAllByRole('link', { name: /^(Development|Security|Deployment|Troubleshooting)$/ }),
            ).toHaveLength(4);
            expect(screen.queryByText(/% correct/)).not.toBeInTheDocument();
            expect(screen.getByText('Loading your recent attempts...')).toBeInTheDocument();
            // One text for the four bars, which wait for the same read, not one each.
            expect(screen.getAllByText('Loading your accuracy...')).toHaveLength(1);
            // The next step does not wait for the progress.
            expect(screen.getByRole('link', { name: 'Start a quiz' })).toBeInTheDocument();
        });

        it('shows a loading label for the next step while the rest is there', async () => {
            await signIn();
            getRecommendations.mockReturnValue(NEVER);

            await showPage();

            expect(screen.getByText('Loading your next step...')).toBeInTheDocument();
            expect(screen.getByText('No completed attempts yet.')).toBeInTheDocument();
            expect(screen.getAllByText(/% of the exam/)).toHaveLength(4);
        });
    });

    describe('when a read fails', () => {
        it('leaves the domains and the attempts without data and says so, with the next step in place', async () => {
            await signIn();
            fail();
            getProgress.mockRejectedValue(new Error('The database is on fire.'));

            await showPage();

            const alerts = screen.getAllByRole('alert').map((alert) => alert.textContent);
            expect(alerts).toEqual(['We could not load your accuracy.', 'We could not load your recent attempts.']);
            expect(screen.getAllByText(/% of the exam/)).toHaveLength(4);
            expect(screen.getByRole('link', { name: 'Start a quiz' })).toBeInTheDocument();
            expect(screen.getByTestId('app-shell')).toHaveTextContent('Page of Ada Lovelace');
        });

        it('says so in place of the next step and leaves the rest of the page as it is', async () => {
            await signIn();
            fail();
            getRecommendations.mockRejectedValue(new Error('The database is on fire.'));
            getProgress.mockResolvedValue(progressOf());

            await showPage();

            expect(screen.getByRole('alert')).toHaveTextContent('We could not load your next step.');
            expect(screen.getAllByText(/% of the exam/)).toHaveLength(4);
            expect(screen.getByText('No completed attempts yet.')).toBeInTheDocument();
        });

        it('logs each failed read once', async () => {
            await signIn();
            const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
            getProgress.mockRejectedValue(new Error('one'));
            getRecommendations.mockRejectedValue(new Error('two'));

            await showPage();

            expect(log).toHaveBeenCalledTimes(2);
        });
    });
});
