import { render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidFilterError } from '@/server/progress/filters';
import { playAttempt } from '@/server/progress/test-support';
import {
    catalogOf,
    createTestQuizDeps,
    fakeClock,
    MINUTE,
    OTHER_USER_ID,
    START,
    USER_ID,
} from '@/server/quiz/test-support';
import type { QuizDeps } from '@/server/quiz/types';

const clock = fakeClock(START);
let quiz: QuizDeps = createTestQuizDeps();
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: (): QuizDeps => quiz }));

const { ProgressPanel } = await import('./progress-panel');

const open = async (userId = USER_ID, filters: Parameters<typeof ProgressPanel>[0]['filters'] = { recentLimit: 10 }) =>
    render(await ProgressPanel({ userId, filters }));

beforeEach(() => {
    clock.set(START);
    quiz = createTestQuizDeps({ catalog: catalogOf([10, 10, 10, 10]), now: clock.now });
});

describe('ProgressPanel', () => {
    it('shows the figures of the user it is given', async () => {
        await playAttempt(quiz, USER_ID, { correct: 3, wrong: 1 });
        await playAttempt(quiz, OTHER_USER_ID, { domain: 'security', correct: 1, wrong: 5 });

        await open();

        const completed = screen.getByText('Completed attempts').parentElement;
        expect(completed).toHaveTextContent('1');
        expect(screen.getByText('Questions answered').parentElement).toHaveTextContent('4');
        expect(screen.getByText('Correct answers').parentElement).toHaveTextContent('3');
        expect(screen.getByText('Accuracy').parentElement).toHaveTextContent('75%');
        expect(screen.getByText('Development')).toBeInTheDocument();
        expect(screen.queryByText('Security')).not.toBeInTheDocument();
    });

    it('links each recent attempt to its summary', async () => {
        clock.set(START + MINUTE);
        const older = await playAttempt(quiz, USER_ID, { correct: 1 });
        clock.set(START + 2 * MINUTE);
        const newer = await playAttempt(quiz, USER_ID, { mode: 'mixed', correct: 1, wrong: 1 });

        await open();

        const links = screen.getAllByRole('link', { name: /view summary/ });
        expect(links.map((link) => link.getAttribute('href'))).toEqual([
            `/quiz/attempt/${newer}`,
            `/quiz/attempt/${older}`,
        ]);
        expect(links[0]).toHaveTextContent('mixed · 1/2 · 50%');
    });

    it('says what is missing for a user with nothing completed, which is not an error', async () => {
        await open();

        expect(screen.getByText('No completed attempts yet.')).toBeInTheDocument();
        expect(screen.getByText('No domain stats yet.')).toBeInTheDocument();
        expect(screen.getByText('Not enough attempts to calculate trend yet.')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows as many recent attempts as asked for', async () => {
        for (let minute = 1; minute <= 4; minute += 1) {
            clock.set(START + minute * MINUTE);
            await playAttempt(quiz, USER_ID, { correct: 1 });
        }

        await open(USER_ID, { recentLimit: 2 });

        const recent = screen.getByRole('heading', { name: 'Recent attempts' }).parentElement;
        expect(within(recent ?? document.body).getAllByRole('listitem')).toHaveLength(2);
    });

    describe('with filters', () => {
        // A topic attempt on 1 December, a mixed one on 10 December and an exam on 20 December, with 1, 2 and 3 answers.
        const playThreeAttempts = async (): Promise<void> => {
            clock.set(Date.UTC(2026, 11, 1, 12));
            await playAttempt(quiz, USER_ID, { mode: 'topic', correct: 1 });
            clock.set(Date.UTC(2026, 11, 10, 12));
            await playAttempt(quiz, USER_ID, { mode: 'mixed', correct: 2 });
            clock.set(Date.UTC(2026, 11, 20, 12));
            await playAttempt(quiz, USER_ID, { mode: 'exam', questions: 3, correct: 3 });
        };
        const answered = (): string | null => screen.getByText('Questions answered').parentElement?.textContent ?? null;

        it('counts only the attempts of the chosen mode', async () => {
            await playThreeAttempts();

            await open(USER_ID, { mode: 'mixed', recentLimit: 10 });

            expect(answered()).toContain('2');
            expect(screen.getByText('Completed attempts').parentElement).toHaveTextContent('1');
        });

        it('counts only the attempts from the first day and up to the last day, both included', async () => {
            await playThreeAttempts();

            await open(USER_ID, { from: '2026-12-10', to: '2026-12-10', recentLimit: 10 });

            expect(answered()).toContain('2');
            expect(screen.getByText('Completed attempts').parentElement).toHaveTextContent('1');
        });
    });

    it('writes the time of an attempt in UTC for a browser that never runs scripts', async () => {
        clock.set(Date.UTC(2026, 11, 24, 15, 0));
        await playAttempt(quiz, USER_ID, { correct: 1 });

        const markup = renderToStaticMarkup(await ProgressPanel({ userId: USER_ID, filters: { recentLimit: 10 } }));

        expect(markup).toContain('Finished <time dateTime="2026-12-24T15:00:00.000Z">2026-12-24 15:00 UTC</time>');
    });

    it('lets an invalid filter reach the page instead of showing unfiltered results', async () => {
        await expect(ProgressPanel({ userId: USER_ID, filters: { recentLimit: 99 } })).rejects.toBeInstanceOf(
            InvalidFilterError,
        );
    });

    it('does not swallow a failure, so Next.js logs it and the boundary around the panel shows the error', async () => {
        quiz.db.$client.close();

        await expect(ProgressPanel({ userId: USER_ID, filters: { recentLimit: 10 } })).rejects.toThrow();
    });
});
