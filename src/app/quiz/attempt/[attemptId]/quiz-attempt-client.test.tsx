import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '@/server/action-result';
import type { AnswerResultDto } from '@/server/quiz/dto';
import type { AnswerInput } from '@/server/quiz/schemas';
import { completed, inProgress, questionOf, revealed, withheld } from './test-attempts';

const submitAnswer = vi.hoisted(() => vi.fn<(input: AnswerInput) => Promise<ActionResult<AnswerResultDto>>>());
const router = vi.hoisted(() => ({ refresh: vi.fn<() => void>(), replace: vi.fn<(path: string) => void>() }));
vi.mock('../../actions', () => ({ submitAnswer, finishQuiz: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { QuizAttemptClient } = await import('./quiz-attempt-client');

// What the page builds on the server and hands over.
const AUTH_BAR = <p>Signed in as Ada</p>;

const SAVED: ActionResult<AnswerResultDto> = {
    ok: true,
    data: { questionKey: 'q1', answer: withheld('q1-a'), answeredCount: 1, totalQuestions: 2 },
};

beforeEach(() => {
    submitAnswer.mockReset();
    router.refresh.mockReset();
    router.replace.mockReset();
});

describe('QuizAttemptClient', () => {
    it.each([
        ['a quiz', inProgress()],
        ['an exam', inProgress({ mode: 'exam' })],
        ['a summary', completed('manual')],
    ])('shows the bar the page gave it at the top of %s, before everything else', (_name, attempt) => {
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={attempt} />);

        // First in the page, as on every other page, and not among the buttons that answer or end the attempt.
        expect(screen.getByRole('main').firstElementChild).toContainElement(screen.getByText('Signed in as Ada'));
    });

    it('opens an attempt that has ended straight to its summary, never to a question', () => {
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={completed('manual')} />);

        expect(screen.getByRole('heading', { name: 'Quiz Summary' })).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: /prompt/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /answer/i })).not.toBeInTheDocument();
    });

    it('shows a single-choice question as radio buttons in a group named by the question', () => {
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={inProgress()} />);

        const group = screen.getByRole('group', { name: 'Prompt q1' });
        const options = within(group).getAllByRole('radio');
        expect(options.map((option) => option.getAttribute('name'))).toEqual(['q1', 'q1', 'q1', 'q1']);
        expect(within(group).getByLabelText('A. Option a of q1')).toBeInTheDocument();
        expect(within(group).getByLabelText('D. Option d of q1')).toBeInTheDocument();
    });

    it('shows a multiple-choice question as checkboxes and says how many to choose', () => {
        const attempt = inProgress({ questions: [{ question: questionOf('q1', 'multi'), answer: null }] });
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={attempt} />);

        const group = screen.getByRole('group', { name: 'Prompt q1' });
        expect(within(group).getAllByRole('checkbox')).toHaveLength(4);
        expect(group).toHaveAccessibleDescription('Select all that apply (at least 2).');
    });

    it('does not move focus when the page opens, and moves it to the question heading when the person navigates', () => {
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={inProgress()} />);
        expect(document.body).toHaveFocus();

        fireEvent.click(screen.getByRole('button', { name: 'Next' }));

        expect(screen.getByRole('heading', { name: 'Question 2 of 2' })).toHaveFocus();
    });

    it('cannot submit a multiple-choice answer with one option, and can with two', () => {
        const attempt = inProgress({ questions: [{ question: questionOf('q1', 'multi'), answer: null }] });
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={attempt} />);
        const submit = screen.getByRole('button', { name: 'Submit answer' });

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        expect(submit).toBeDisabled();
        fireEvent.click(screen.getByLabelText('B. Option b of q1'));
        expect(submit).toBeEnabled();
    });

    it('moves focus to the feedback once the answer is in and the page has the stored result', async () => {
        submitAnswer.mockResolvedValue(SAVED);
        const before = inProgress({ mode: 'topic' });
        const { rerender } = render(<QuizAttemptClient authBar={AUTH_BAR} attempt={before} />);

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());

        // What `router.refresh()` brings: the same attempt with the answer stored and its feedback revealed.
        rerender(
            <QuizAttemptClient
                authBar={AUTH_BAR}
                attempt={inProgress({
                    mode: 'topic',
                    questions: [
                        { question: questionOf('q1'), answer: revealed(['q1-a'], ['q1-b']) },
                        { question: questionOf('q2'), answer: null },
                    ],
                })}
            />,
        );

        const feedback = screen.getByRole('group', { name: 'Feedback' });
        expect(feedback).toHaveFocus();
        expect(feedback).toHaveTextContent('Incorrect answer');
        expect(feedback).toHaveTextContent('Because.');
        expect(screen.getByLabelText(/A\. Option a of q1/)).toBeDisabled();
        // Not by colour alone: the right and the wrong option are named in text.
        expect(screen.getByText('✓ correct')).toBeInTheDocument();
        expect(screen.getByText('✕ selected')).toBeInTheDocument();
    });

    it('does not move focus to feedback of a question that was answered before', () => {
        const attempt = inProgress({
            mode: 'topic',
            questions: [
                { question: questionOf('q1'), answer: revealed(['q1-a'], ['q1-a']) },
                { question: questionOf('q2'), answer: null },
            ],
        });
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={attempt} />);

        expect(screen.getByRole('group', { name: 'Feedback' })).not.toHaveFocus();
    });

    it('shows an exam with a timer, no feedback, and says politely that an answer was saved', async () => {
        submitAnswer.mockResolvedValue(SAVED);
        const now = Date.now();
        const exam = (answer: ReturnType<typeof withheld> | null): ReturnType<typeof inProgress> =>
            inProgress({
                mode: 'exam',
                serverTime: now,
                expiresAt: now + 3_600_000,
                questions: [
                    { question: questionOf('q1'), answer },
                    { question: questionOf('q2'), answer: null },
                ],
            });
        const { rerender } = render(<QuizAttemptClient authBar={AUTH_BAR} attempt={exam(null)} />);

        expect(await screen.findByRole('timer')).toHaveTextContent('1:00:0');
        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());
        // What `router.refresh()` brings: the answer stored, with nothing revealed.
        rerender(<QuizAttemptClient authBar={AUTH_BAR} attempt={exam(withheld('q1-a'))} />);

        expect(screen.getByText('Answer saved.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
        expect(screen.queryByRole('group', { name: 'Feedback' })).not.toBeInTheDocument();
    });

    it('ends in the summary, with no error, when the answer arrives after the exam was ended elsewhere', async () => {
        submitAnswer.mockResolvedValue({
            ok: false,
            code: 'conflict',
            message: 'This quiz attempt is already finished.',
        });
        const { rerender } = render(<QuizAttemptClient authBar={AUTH_BAR} attempt={inProgress({ mode: 'exam' })} />);

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
        await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2)); // when it appeared, and for the conflict
        // What `router.refresh()` brings: the attempt as the server ended it.
        rerender(<QuizAttemptClient authBar={AUTH_BAR} attempt={completed('expired', 'exam')} />);

        expect(screen.getByRole('heading', { name: 'Quiz Summary' })).toBeInTheDocument();
        expect(screen.queryByText('This quiz attempt is already finished.')).not.toBeInTheDocument();
        expect(router.replace).not.toHaveBeenCalled();
    });

    it('shows what went wrong and keeps the selection', async () => {
        submitAnswer.mockRejectedValue(new Error('connect ECONNREFUSED'));
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={inProgress()} />);

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
        expect(screen.getByLabelText('A. Option a of q1')).toBeChecked();
    });

    it('disables the buttons while the answer is being saved', async () => {
        let done = (): void => undefined;
        submitAnswer.mockReturnValue(
            new Promise<ActionResult<AnswerResultDto>>((resolve) => {
                done = () => resolve(SAVED);
            }),
        );
        render(<QuizAttemptClient authBar={AUTH_BAR} attempt={inProgress()} />);

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));

        const saving = await screen.findByRole('button', { name: 'Submitting...' });
        expect(saving).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Finish attempt' })).toBeDisabled();
        done();
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    });
});
