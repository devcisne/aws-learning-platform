import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QuizSummary } from './quiz-summary';
import { completed } from './test-attempts';

describe('QuizSummary', () => {
    it('renders the per-domain breakdown', () => {
        render(<QuizSummary attempt={completed('manual')} />);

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
        render(<QuizSummary attempt={completed('expired')} />);

        expect(screen.getByText(/time ran out/i)).toBeInTheDocument();
    });

    it('does not show the time-out badge for a manual finish', () => {
        render(<QuizSummary attempt={completed('manual')} />);

        expect(screen.queryByText(/time ran out/i)).not.toBeInTheDocument();
    });

    it('has the score as its heading, and says the kind of quiz, how many questions and the time used as plain text', () => {
        render(<QuizSummary attempt={completed('manual')} />);

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1 of 2 correct (50%)');
        expect(screen.getByText(/Mixed quiz · 2 questions · 1 answered · time used: 0:04:00/i)).toBeInTheDocument();
    });

    it('offers a new quiz, and nothing it cannot do', () => {
        render(<QuizSummary attempt={completed('manual')} />);

        expect(screen.getByRole('link', { name: 'New quiz' })).toHaveAttribute('href', '/quiz/start');
        expect(screen.queryByText(/review the mistakes/i)).not.toBeInTheDocument();
    });

    it('opens the questions that were wrong or not answered, and folds the ones that were right', () => {
        render(<QuizSummary attempt={completed('manual')} />);

        const answered = screen.getByText('Answered question').closest('details');
        const skipped = screen.getByText('Skipped question').closest('details');
        expect(answered).not.toHaveAttribute('open');
        expect(skipped).toHaveAttribute('open');
    });

    it('opens a question that was answered wrongly, calls it incorrect and shows the explanation; a folded one can be opened', () => {
        const attempt = completed('manual');
        const [first, ...rest] = attempt.result.review;
        if (!first) throw new Error('The attempt has questions.');
        const wrong = {
            ...attempt,
            result: {
                ...attempt.result,
                review: [{ ...first, isCorrect: false, selectedOptionIds: ['q1-b'] }, ...rest],
            },
        };
        render(<QuizSummary attempt={wrong} />);

        const article = screen.getByText('Answered question').closest('article') as HTMLElement;
        expect(article.querySelector('details')).toHaveAttribute('open');
        expect(within(article).getByText('Incorrect')).toBeInTheDocument();
        expect(within(article).getByText('Explanation 1')).toBeVisible();

        render(<QuizSummary attempt={completed('manual')} />);
        const folded = screen.getAllByText('Answered question')[1]?.closest('details');
        expect(folded).not.toHaveAttribute('open');
        fireEvent.click(folded?.querySelector('summary') as HTMLElement);
        expect(folded).toHaveAttribute('open');
    });

    it('shows number, prompt and result in words on the line of each question', () => {
        render(<QuizSummary attempt={completed('manual')} />);

        const line = screen.getByText('Skipped question').closest('summary');
        expect(line).toHaveTextContent('2.');
        expect(line).toHaveTextContent('Not answered');
        expect(screen.getByText('Answered question').closest('summary')).toHaveTextContent('Correct');
    });

    it('keeps the question in the order of the attempt, one after the other', () => {
        render(<QuizSummary attempt={completed('manual')} />);

        const prompts = screen.getAllByRole('article').map((article) => article.querySelector('summary')?.textContent);
        expect(prompts[0]).toContain('Answered question');
        expect(prompts[1]).toContain('Skipped question');
    });

    it('shows the time-out as plain text for an exam that ended by itself', () => {
        render(<QuizSummary attempt={completed('expired', 'exam')} />);

        expect(screen.getByText('Time ran out, so the exam ended by itself.')).toBeInTheDocument();
        expect(screen.getByText(/Timed exam/)).toBeInTheDocument();
    });

    it('labels unanswered questions in the review', () => {
        render(<QuizSummary attempt={completed('manual')} />);

        const skipped = screen.getByText('Skipped question').closest('article');
        expect(skipped).not.toBeNull();
        expect(within(skipped as HTMLElement).getByText('Not answered')).toBeInTheDocument();
        const answered = screen.getByText('Answered question').closest('article');
        expect(within(answered as HTMLElement).getByText('Correct')).toBeInTheDocument();
    });

    it('shows the texts of the options in the order of the attempt, not only their ids', () => {
        render(<QuizSummary attempt={completed('manual')} />);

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
        render(<QuizSummary attempt={completed('manual')} />);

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
