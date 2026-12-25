import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QuizSummary } from './quiz-summary';
import { completed } from './test-attempts';

const AUTH_BAR = <p>Signed in as Ada</p>;

describe('QuizSummary', () => {
    it('shows the bar the page gave it', () => {
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('manual')} />);

        expect(screen.getByText('Signed in as Ada')).toBeInTheDocument();
    });

    it('renders the per-domain breakdown', () => {
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('manual')} />);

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
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('expired')} />);

        expect(screen.getByText(/time ran out/i)).toBeInTheDocument();
    });

    it('does not show the time-out badge for a manual finish', () => {
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('manual')} />);

        expect(screen.queryByText(/time ran out/i)).not.toBeInTheDocument();
    });

    it('shows the score and the time used', () => {
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('manual')} />);

        expect(screen.getByText(/score: 1\/2 \(50%\)/i)).toBeInTheDocument();
        expect(screen.getByText(/time used: 0:04:00/i)).toBeInTheDocument();
    });

    it('labels unanswered questions in the review', () => {
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('manual')} />);

        const skipped = screen.getByText('Skipped question').closest('article');
        expect(skipped).not.toBeNull();
        expect(within(skipped as HTMLElement).getByText('Not answered')).toBeInTheDocument();
        const answered = screen.getByText('Answered question').closest('article');
        expect(within(answered as HTMLElement).getByText('Correct')).toBeInTheDocument();
    });

    it('shows the texts of the options in the order of the attempt, not only their ids', () => {
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('manual')} />);

        const answered = screen.getByText('Answered question').closest('article') as HTMLElement;
        const options = within(answered).getAllByRole('listitem');
        expect(options.map((option) => option.textContent)).toEqual([
            expect.stringContaining('A. Option a of q1'),
            expect.stringContaining('B. Option b of q1'),
            expect.stringContaining('C. Option c of q1'),
            expect.stringContaining('D. Option d of q1'),
        ]);
    });

    it('says in words which option was chosen and which was correct', () => {
        render(<QuizSummary authBar={AUTH_BAR} attempt={completed('manual')} />);

        const answered = screen.getByText('Answered question').closest('article') as HTMLElement;
        const [first, second] = within(answered).getAllByRole('listitem');
        expect(first).toHaveTextContent('Your answer');
        expect(first).toHaveTextContent('Correct answer');
        expect(second).not.toHaveTextContent('Your answer');
        expect(second).not.toHaveTextContent('Correct answer');

        const skipped = screen.getByText('Skipped question').closest('article') as HTMLElement;
        const skippedOptions = within(skipped).getAllByRole('listitem');
        expect(skippedOptions[1]).toHaveTextContent('Correct answer');
        expect(within(skipped).queryByText(/your answer/i)).not.toBeInTheDocument();
    });
});
