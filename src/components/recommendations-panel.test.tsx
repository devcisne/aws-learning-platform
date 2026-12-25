import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playAttempt } from '@/server/progress/test-support';
import { catalogOf, createTestQuizDeps, fakeClock, OTHER_USER_ID, START, USER_ID } from '@/server/quiz/test-support';
import type { QuizDeps } from '@/server/quiz/types';

const clock = fakeClock(START);
let quiz: QuizDeps = createTestQuizDeps();
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: (): QuizDeps => quiz }));

const { RecommendationsPanel } = await import('./recommendations-panel');

const open = async (userId = USER_ID) => render(await RecommendationsPanel({ userId }));

beforeEach(() => {
    clock.set(START);
    quiz = createTestQuizDeps({ catalog: catalogOf([10, 10, 10, 10]), now: clock.now });
});

describe('RecommendationsPanel', () => {
    it('shows the empty state with a way to take a quiz to a new user, not an error', async () => {
        await open();

        expect(screen.getByText('Complete a few quiz attempts to unlock personalized recommendations.')).toBeVisible();
        expect(screen.getByRole('link', { name: 'Start a quiz →' })).toHaveAttribute('href', '/quiz/start');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows the empty state while no topic has enough answers', async () => {
        await playAttempt(quiz, USER_ID, { wrong: 2 });

        await open();

        expect(screen.getByRole('link', { name: 'Start a quiz →' })).toBeInTheDocument();
    });

    it('explains each recommendation and links to review the topic and to retry it', async () => {
        await playAttempt(quiz, USER_ID, { domain: 'security', correct: 1, wrong: 3 });
        await playAttempt(quiz, OTHER_USER_ID, { domain: 'deployment', wrong: 5 });

        await open();

        expect(screen.getByText('Security topic')).toBeInTheDocument();
        expect(screen.queryByText('Deployment topic')).not.toBeInTheDocument();
        expect(screen.getByText('25% accuracy over 4 questions; last attempted 0 days ago.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Review topic' })).toHaveAttribute(
            'href',
            '/study/topic/security-topic',
        );
        // The retry link lands on the quiz start form preset to a topic quiz for this topic.
        expect(screen.getByRole('link', { name: 'Retry quiz' })).toHaveAttribute(
            'href',
            '/quiz/start?mode=topic&topic=security-topic',
        );
    });
});
