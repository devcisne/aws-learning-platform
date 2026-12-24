import type { FinishQuizAttemptResponseDto } from '@/types/quiz';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QuizSummary } from './quiz-summary';

const buildSummary = (finishReason: 'manual' | 'expired'): FinishQuizAttemptResponseDto => ({
    attempt: {
        id: 'attempt-1',
        status: 'completed',
        startedAt: '2026-11-11T10:00:00.000Z',
        finishedAt: '2026-11-11T10:04:00.000Z',
        totalQuestions: 2,
        finishReason,
    },
    summary: {
        correctCount: 1,
        answeredCount: 1,
        scorePercent: 50,
        domainBreakdown: [
            {
                domainId: 'd1',
                domainTitle: 'Development with AWS Services',
                totalQuestions: 1,
                correctCount: 1,
                accuracyPercent: 100,
            },
            { domainId: 'd2', domainTitle: 'Security', totalQuestions: 1, correctCount: 0, accuracyPercent: 0 },
        ],
    },
    review: [
        {
            questionId: 'q1',
            topicId: 't1',
            domainId: 'd1',
            isAnswered: true,
            prompt: 'Answered question',
            questionType: 'single',
            isCorrect: true,
            selectedOptionIds: ['a'],
            correctOptionIds: ['a'],
            explanation: 'Explanation 1',
        },
        {
            questionId: 'q2',
            topicId: 't2',
            domainId: 'd2',
            isAnswered: false,
            prompt: 'Skipped question',
            questionType: 'single',
            isCorrect: false,
            selectedOptionIds: [],
            correctOptionIds: ['b'],
            explanation: 'Explanation 2',
        },
    ],
});

describe('QuizSummary', () => {
    it('renders the per-domain breakdown', () => {
        render(<QuizSummary summary={buildSummary('manual')} />);

        const table = screen.getByRole('table', { name: /results by domain/i });
        const rows = within(table).getAllByRole('row').slice(1);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent('Development with AWS Services');
        expect(rows[0]).toHaveTextContent('1/1');
        expect(rows[0]).toHaveTextContent('100%');
        expect(rows[1]).toHaveTextContent('Security');
        expect(rows[1]).toHaveTextContent('0%');
    });

    it('marks an attempt that ended because time ran out', () => {
        render(<QuizSummary summary={buildSummary('expired')} />);

        expect(screen.getByText(/time ran out/i)).toBeInTheDocument();
    });

    it('does not show the time-out badge for a manual finish', () => {
        render(<QuizSummary summary={buildSummary('manual')} />);

        expect(screen.queryByText(/time ran out/i)).not.toBeInTheDocument();
    });

    it('shows the time used', () => {
        render(<QuizSummary summary={buildSummary('manual')} />);

        expect(screen.getByText(/time used: 0:04:00/i)).toBeInTheDocument();
    });

    it('labels unanswered questions in the review', () => {
        render(<QuizSummary summary={buildSummary('manual')} />);

        const skipped = screen.getByText('Skipped question').closest('article');
        expect(skipped).not.toBeNull();
        expect(within(skipped as HTMLElement).getByText('Not answered')).toBeInTheDocument();
        const answered = screen.getByText('Answered question').closest('article');
        expect(within(answered as HTMLElement).getByText('Correct')).toBeInTheDocument();
    });
});
