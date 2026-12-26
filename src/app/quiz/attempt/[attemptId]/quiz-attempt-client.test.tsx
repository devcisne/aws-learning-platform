import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '@/server/action-result';
import type { AnswerResultDto } from '@/server/quiz/dto';
import type { AnswerInput, AttemptRefInput } from '@/server/quiz/schemas';
import { inProgress, questionOf, revealed, withheld } from './test-attempts';

const submitAnswer = vi.hoisted(() => vi.fn<(input: AnswerInput) => Promise<ActionResult<AnswerResultDto>>>());
const finishQuiz = vi.hoisted(() => vi.fn<(input: AttemptRefInput) => Promise<ActionResult>>());
const router = vi.hoisted(() => ({ refresh: vi.fn<() => void>(), replace: vi.fn<(path: string) => void>() }));
vi.mock('../../actions', () => ({ submitAnswer, finishQuiz }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { QuizAttemptClient } = await import('./quiz-attempt-client');

const SAVED: ActionResult<AnswerResultDto> = {
    ok: true,
    data: { questionKey: 'q1', answer: withheld('q1-a'), answeredCount: 1, totalQuestions: 2 },
};
const FINISHED: ActionResult = { ok: true, data: undefined };

const show = (attempt: ReturnType<typeof inProgress>) =>
    render(<QuizAttemptClient attempt={attempt} appName="DVA-C03 Study" />);

// An exam as the server would send it, one entry per question: the option stored for it, or null.
const examOf = (answers: (string | null)[], msFromNow = 3_600_000): ReturnType<typeof inProgress> => {
    const now = Date.now();
    return inProgress({
        mode: 'exam',
        serverTime: now,
        expiresAt: now + msFromNow,
        questions: answers.map((answer, index) => ({
            question: questionOf(`q${index + 1}`),
            answer: answer === null ? null : withheld(answer),
        })),
    });
};

// A practice quiz whose questions are answered (with feedback) or not.
const practiceOf = (answered: boolean[]): ReturnType<typeof inProgress> =>
    inProgress({
        mode: 'topic',
        questions: answered.map((isAnswered, index) => ({
            question: questionOf(`q${index + 1}`),
            answer: isAnswered ? revealed([`q${index + 1}-a`], [`q${index + 1}-a`]) : null,
        })),
    });

// With fake timers: lets the countdown reach zero, and then the automatic finish, which React starts in an effect of
// its own, run.
const runOutTheClock = async (): Promise<void> => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
    });
    await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
    });
};

const click = (name: string | RegExp): void => {
    fireEvent.click(screen.getByRole('button', { name }));
};

beforeEach(() => {
    submitAnswer.mockReset();
    finishQuiz.mockReset();
    finishQuiz.mockResolvedValue(FINISHED);
    router.refresh.mockReset();
    router.replace.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('QuizAttemptClient', () => {
    it('shows a single-choice question as radio buttons in a group named by the question', () => {
        show(inProgress());

        const group = screen.getByRole('group', { name: 'Prompt q1' });
        const options = within(group).getAllByRole('radio');
        expect(options.map((option) => option.getAttribute('name'))).toEqual(['q1', 'q1', 'q1', 'q1']);
        expect(within(group).getByLabelText('A. Option a of q1')).toBeInTheDocument();
        expect(within(group).getByLabelText('D. Option d of q1')).toBeInTheDocument();
    });

    it('shows a multiple-choice question as checkboxes and says how many to choose', () => {
        show(inProgress({ questions: [{ question: questionOf('q1', 'multi'), answer: null }] }));

        const group = screen.getByRole('group', { name: 'Prompt q1' });
        expect(within(group).getAllByRole('checkbox')).toHaveLength(4);
        expect(group).toHaveAccessibleDescription('Select all that apply (at least 2).');
    });

    it('does not move focus when the page opens, and moves it to the question heading when the person navigates', () => {
        show(inProgress());
        expect(document.body).toHaveFocus();

        click('Skip');

        expect(screen.getByRole('heading', { name: 'Question 2 of 2' })).toHaveFocus();
    });

    it('cannot submit a multiple-choice answer with one option, and can with two', () => {
        show(inProgress({ questions: [{ question: questionOf('q1', 'multi'), answer: null }] }));
        const submit = screen.getByRole('button', { name: 'Submit answer' });

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        expect(submit).toBeDisabled();
        fireEvent.click(screen.getByLabelText('B. Option b of q1'));
        expect(submit).toBeEnabled();
    });

    it('moves focus to the feedback once the answer is in and the page has the stored result', async () => {
        submitAnswer.mockResolvedValue(SAVED);
        const { rerender } = show(inProgress({ mode: 'topic' }));

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Submit answer');
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());

        // What `router.refresh()` brings: the same attempt with the answer stored and its feedback revealed.
        rerender(
            <QuizAttemptClient
                appName="DVA-C03 Study"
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
        // The same words as the summary: the chosen wrong option says "Your answer", the right one "Correct answer".
        expect(screen.getByText('Correct answer')).toBeInTheDocument();
        expect(screen.getByText('Your answer')).toBeInTheDocument();
        expect(screen.getByLabelText(/A\. Option a of q1/).closest('li')).toHaveClass('border-dashed');
        expect(screen.getByLabelText(/B\. Option b of q1/).closest('li')).toHaveClass('border-solid');
    });

    it('does not move focus to feedback of a question that was answered before', () => {
        show(practiceOf([true, false]));

        expect(screen.getByRole('group', { name: 'Feedback' })).not.toHaveFocus();
    });

    it('shows an exam with a timer, no feedback, and says politely that an answer was saved', async () => {
        submitAnswer.mockResolvedValue(SAVED);
        const { rerender } = show(examOf([null, null]));

        expect(await screen.findByRole('timer')).toHaveTextContent('1:00:0');
        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Save answer');
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());
        // What `router.refresh()` brings: the answer stored, with nothing revealed.
        rerender(<QuizAttemptClient appName="DVA-C03 Study" attempt={examOf(['q1-a', null])} />);

        expect(screen.getByText('Answer saved.')).toBeInTheDocument();
        expect(screen.getByText('Saved')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save answer' })).toBeDisabled();
        expect(screen.queryByRole('group', { name: 'Feedback' })).not.toBeInTheDocument();
    });

    it('asks for the attempt as the server has it, with no error, when the answer arrives after the exam was ended elsewhere', async () => {
        submitAnswer.mockResolvedValue({
            ok: false,
            code: 'conflict',
            message: 'This quiz attempt is already finished.',
        });
        show(inProgress({ mode: 'exam' }));

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Save answer');
        // When it appeared, and for the conflict. The page then shows the summary, as the server ended the attempt.
        await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2));

        expect(screen.queryByText('This quiz attempt is already finished.')).not.toBeInTheDocument();
        expect(router.replace).not.toHaveBeenCalled();
    });

    it('shows what went wrong and keeps the selection', async () => {
        submitAnswer.mockRejectedValue(new Error('connect ECONNREFUSED'));
        show(inProgress());

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Submit answer');

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.'),
        );
        expect(screen.getByLabelText('A. Option a of q1')).toBeChecked();
    });

    it('disables the buttons while the answer is being saved', async () => {
        let done = (): void => undefined;
        submitAnswer.mockReturnValue(
            new Promise<ActionResult<AnswerResultDto>>((resolve) => {
                done = () => resolve(SAVED);
            }),
        );
        show(inProgress());

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Submit answer');

        const saving = await screen.findByRole('button', { name: 'Submitting...' });
        expect(saving).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Finish quiz' })).toBeDisabled();
        done();
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    });
});

describe('a practice quiz', () => {
    it('has a thin header with the app name, the kind of quiz and a way out, and no sidebar or user name', () => {
        show(practiceOf([false, false]));

        expect(screen.getByText('DVA-C03 Study')).toBeInTheDocument();
        expect(screen.getByText('Topic quiz')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Leave quiz' })).toHaveAttribute('href', '/quiz/start');
        expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).toBeInTheDocument();
    });

    it('offers to submit before an answer, and quiet ways to go back, skip ahead or finish early', () => {
        show(practiceOf([false, false]));

        const bar = screen.getByRole('group', { name: 'Question actions' });
        expect(within(bar).getByRole('button', { name: 'Submit answer' })).toBeDisabled();
        expect(within(bar).getByRole('button', { name: 'Previous' })).toBeDisabled();
        expect(within(bar).getByRole('button', { name: 'Skip' })).toBeEnabled();
        expect(within(bar).getByRole('button', { name: 'Finish quiz' })).toBeEnabled();
    });

    it('says the verdict in words in the bar after an answer, with "Next question"', () => {
        show(
            inProgress({
                mode: 'topic',
                questions: [
                    { question: questionOf('q1'), answer: revealed(['q1-a'], ['q1-b']) },
                    { question: questionOf('q2'), answer: null },
                ],
            }),
        );

        const bar = screen.getByRole('group', { name: 'Question actions' });
        expect(bar).toHaveTextContent('Not quite. The answer is B.');
        expect(within(bar).getByRole('button', { name: 'Next question' })).toBeEnabled();
        expect(within(bar).queryByRole('button', { name: 'Submit answer' })).not.toBeInTheDocument();
    });

    it('says "Correct." when the answer was right', () => {
        show(practiceOf([true, false]));

        expect(screen.getByRole('group', { name: 'Question actions' })).toHaveTextContent('Correct.');
    });

    it('moves to the next question, with focus on its heading', () => {
        show(practiceOf([true, false]));

        click('Next question');

        expect(screen.getByRole('heading', { name: 'Question 2 of 2' })).toHaveFocus();
    });

    it('finishes without asking from "See results" when every question has an answer', async () => {
        show(practiceOf([true, true]));
        click('Next question');

        click('See results');

        await waitFor(() => expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('asks before finishing from "See results" when a question was skipped, and says how many', () => {
        show(practiceOf([true, false, true]));
        click('Next question');
        click('Skip');

        click('See results');

        const dialog = screen.getByRole('dialog', { name: 'Finish the quiz?' });
        expect(dialog).toHaveTextContent('1 question is unanswered. It counts as incorrect.');
        expect(finishQuiz).not.toHaveBeenCalled();
    });

    it('asks before an early "Finish quiz" when questions are unanswered, and "Keep going" leaves everything as it was', () => {
        show(practiceOf([false, false]));
        fireEvent.click(screen.getByLabelText('B. Option b of q1'));

        click('Finish quiz');
        expect(screen.getByRole('dialog', { name: 'Finish the quiz?' })).toHaveTextContent(
            '2 questions are unanswered',
        );
        expect(screen.getByRole('button', { name: 'Keep going' })).toHaveFocus();
        click('Keep going');

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(finishQuiz).not.toHaveBeenCalled();
        expect(submitAnswer).not.toHaveBeenCalled();
        expect(screen.getByLabelText('B. Option b of q1')).toBeChecked();
    });

    it('finishes from the confirmation, and from an early "Finish quiz" when everything is answered, without asking', async () => {
        const { unmount } = show(practiceOf([false, false]));
        click('Finish quiz');
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finish now' }));
        await waitFor(() => expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1' }));
        unmount();
        finishQuiz.mockClear();

        show(practiceOf([true, true]));
        click('Finish quiz');

        await waitFor(() => expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('an exam', () => {
    it('lists every question in a panel, each with its status in its name, and marks the current one', () => {
        show(examOf(['q1-a', null, null]));
        click(/^Question 3,/);
        fireEvent.click(screen.getByLabelText('C. Option c of q3'));
        click(/^Question 1,/);

        const list = screen.getByRole('navigation', { name: 'Exam questions' });
        const names = within(list)
            .getAllByRole('button')
            .map((button) => button.getAttribute('aria-label') ?? button.textContent);
        expect(names).toEqual([
            'Question 1, answered, current',
            'Question 2, not answered',
            'Question 3, selection not saved',
            'Finish exam',
        ]);
    });

    it('says how exams are checked once, in the panel, and not above the question', () => {
        show(examOf([null, null]));

        const sentence = /Answers are checked when the exam ends/;
        expect(screen.getAllByText(sentence)).toHaveLength(1);
        expect(
            within(screen.getByRole('navigation', { name: 'Exam questions' })).getByText(sentence),
        ).toBeInTheDocument();
        expect(within(screen.getByRole('main')).queryByText(sentence)).not.toBeInTheDocument();
    });

    it('explains every mark of the list in its legend', () => {
        show(examOf(['q1-a', null]));

        const list = screen.getByRole('navigation', { name: 'Exam questions' });
        expect(list).toHaveTextContent(
            'Filled: answered. Plain: not answered. Dot: selection not saved. Underline: the question you are on.',
        );
    });

    it('marks a question whose selection is not saved with a dot, and no other question', () => {
        show(examOf(['q1-a', null, null]));
        click(/^Question 3,/);
        fireEvent.click(screen.getByLabelText('C. Option c of q3'));

        const dotOf = (name: RegExp): Element | null =>
            screen.getByRole('button', { name }).querySelector('[data-mark="unsaved"]');
        expect(dotOf(/^Question 3,/)).not.toBeNull();
        expect(dotOf(/^Question 1,/)).toBeNull();
        expect(dotOf(/^Question 2,/)).toBeNull();
    });

    // jsdom has no layout: what can be checked is that the bars that stick to the window say so, which is what
    // globals.css uses to keep keyboard focus clear of them. How it looks needs a browser.
    it('marks the bars that stick to the window, so that keyboard focus is kept clear of them', () => {
        show(examOf([null, null]));

        expect(document.querySelector('[data-sticky-top]')).toHaveTextContent('Time left');
        expect(screen.getByRole('group', { name: 'Question actions' })).toHaveAttribute('data-sticky-bottom');
    });

    it('shows the time left and the answered count outside the panel that can be hidden', async () => {
        show(examOf(['q1-a', null]));
        const panel = document.getElementById('exam-panel');

        expect(panel).not.toContainElement(await screen.findByRole('timer'));
        expect(panel).not.toContainElement(screen.getByText('1 of 2 answered'));
    });

    it('moves focus to the question heading when the number of the question already open is chosen', () => {
        show(examOf([null, null]));
        expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).not.toHaveFocus();

        click(/^Question 1,/);

        expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).toHaveFocus();
    });

    it('moves focus to the question heading when the dialog is closed without finishing', () => {
        show(examOf([null, null]));
        click('Finish exam');

        click('Keep going');

        expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).toHaveFocus();
    });

    it('says which question could not be saved when the failure arrives after moving to another', async () => {
        let fail = (): void => undefined;
        submitAnswer.mockReturnValue(
            new Promise<ActionResult<AnswerResultDto>>((resolve) => {
                fail = () => resolve({ ok: false, code: 'invalid', message: 'The server is busy.' });
            }),
        );
        show(examOf([null, null]));
        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Save answer');
        click(/^Question 2,/);

        act(() => {
            fail();
        });

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent('Question 1 could not be saved. The server is busy.'),
        );
    });

    it('shows a failure under the question it is about, without naming it', async () => {
        submitAnswer.mockRejectedValue(new Error('connect ECONNREFUSED'));
        show(examOf([null, null]));
        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Save answer');
        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.'),
        );
        expect(screen.getByRole('alert')).not.toHaveTextContent('could not be saved');

        click(/^Question 2,/);

        // Moving on clears the message, as it always did: the failure was about what is no longer on screen.
        expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    });

    it('lists 65 questions with "Finish exam" after them, in the panel', () => {
        show(examOf(Array.from({ length: 65 }, () => null)));

        const list = screen.getByRole('navigation', { name: 'Exam questions' });
        expect(within(list).getAllByRole('button', { name: /^Question \d+,/ })).toHaveLength(65);
        const buttons = within(list).getAllByRole('button');
        expect(buttons[buttons.length - 1]).toHaveAccessibleName('Finish exam');
    });

    it('keeps an unsaved selection when jumping to another question, and marks the one left as unsaved', () => {
        show(examOf([null, null, null]));

        fireEvent.click(screen.getByLabelText('B. Option b of q1'));
        click(/^Question 3,/);

        expect(screen.getByRole('heading', { name: 'Question 3 of 3' })).toHaveFocus();
        expect(screen.getByRole('button', { name: 'Question 1, selection not saved' })).toBeInTheDocument();
        click(/^Question 1,/);
        expect(screen.getByLabelText('B. Option b of q1')).toBeChecked();
        expect(submitAnswer).not.toHaveBeenCalled();
    });

    it('does not count an unsaved selection as answered, and says it is not saved, then that it is', async () => {
        submitAnswer.mockResolvedValue(SAVED);
        const { rerender } = show(examOf([null, null]));
        expect(screen.getByText('0 of 2 answered')).toBeInTheDocument();
        expect(screen.getByText('No answer yet')).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));

        expect(screen.getByText('Not saved yet')).toBeInTheDocument();
        expect(screen.getByText('0 of 2 answered')).toBeInTheDocument();

        click('Save answer');
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());
        rerender(<QuizAttemptClient appName="DVA-C03 Study" attempt={examOf(['q1-a', null])} />);

        expect(screen.getByText('Saved')).toBeInTheDocument();
        expect(screen.getByText('1 of 2 answered')).toBeInTheDocument();
    });

    it('says "Not saved yet" for an answered question whose selection was changed', () => {
        show(examOf(['q1-a', null]));

        fireEvent.click(screen.getByLabelText('B. Option b of q1'));

        expect(screen.getByText('Not saved yet')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Question 1, selection not saved, current' })).toBeInTheDocument();
    });

    it('does not move to the next question by itself after saving', async () => {
        submitAnswer.mockResolvedValue(SAVED);
        show(examOf([null, null]));

        fireEvent.click(screen.getByLabelText('A. Option a of q1'));
        click('Save answer');
        await waitFor(() => expect(router.refresh).toHaveBeenCalled());

        expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).toBeInTheDocument();
    });

    it('shows the time left and the answered count with the panel visible, and still with it hidden, and does not remember the choice', async () => {
        show(examOf(['q1-a', null]));
        expect(await screen.findByRole('timer')).toBeInTheDocument();
        const toggle = screen.getByRole('button', { name: 'Hide question list' });
        expect(toggle).toHaveAttribute('aria-expanded', 'true');

        fireEvent.click(toggle);

        expect(screen.getByRole('button', { name: 'Show question list' })).toHaveAttribute('aria-expanded', 'false');
        expect(document.getElementById('exam-panel')).toHaveAttribute('data-collapsed', 'true');
        expect(screen.getByRole('timer')).toBeInTheDocument();
        expect(screen.getByText('1 of 2 answered')).toBeInTheDocument();
        // Nothing is written for the sidebar: the choice is about this exam only.
        expect(document.cookie).not.toContain('sidebar');
    });

    it('has one countdown and one announcement of the time, whatever the state of the panel', async () => {
        show(examOf([null, null]));
        await screen.findByRole('timer');

        fireEvent.click(screen.getByRole('button', { name: 'Hide question list' }));

        expect(screen.getAllByRole('timer')).toHaveLength(1);
    });

    describe('the question menu of small screens', () => {
        const panel = (): HTMLElement | null => document.getElementById('exam-panel');

        it('closes when a question is chosen, and stays as it is on large screens, where it is not a menu', () => {
            show(examOf([null, null]));
            click('Questions');
            expect(panel()).toHaveAttribute('data-menu', 'open');

            click(/^Question 2,/);

            expect(panel()).toHaveAttribute('data-menu', 'closed');
            // The panel itself was not hidden: that is the other state, for large screens.
            expect(panel()).toHaveAttribute('data-collapsed', 'false');
            expect(screen.getByRole('heading', { name: 'Question 2 of 2' })).toBeInTheDocument();
        });

        it('closes when finishing is requested, with the confirmation open', () => {
            show(examOf([null, null]));
            click('Questions');

            click('Finish exam');

            expect(panel()).toHaveAttribute('data-menu', 'closed');
            expect(screen.getByRole('dialog')).toBeInTheDocument();
        });
    });

    describe('moving to the question by keyboard', () => {
        it('has a link that skips the panel, to a main element that can take focus', () => {
            show(examOf([null, null]));

            const skip = screen.getByRole('link', { name: 'Skip to main content' });

            const target = screen.getByRole('main');
            expect(skip).toHaveAttribute('href', `#${target.id}`);
            expect(target).toHaveAttribute('tabindex', '-1');
        });
    });

    describe('finishing', () => {
        it('asks first, says how many questions are unanswered and how many have unsaved selections, and starts on "Keep going"', () => {
            show(examOf(['q1-a', null, null, null]));
            fireEvent.click(screen.getByLabelText('B. Option b of q1'));
            click(/^Question 2,/);
            fireEvent.click(screen.getByLabelText('A. Option a of q2'));

            click('Finish exam');

            const dialog = screen.getByRole('dialog', { name: 'Finish the exam?' });
            expect(dialog).toHaveTextContent('3 questions are unanswered. They count as incorrect.');
            expect(dialog).toHaveTextContent(
                '2 questions have a selection that is not saved. Finishing does not save it.',
            );
            expect(within(dialog).getByRole('button', { name: 'Keep going' })).toHaveFocus();
            expect(finishQuiz).not.toHaveBeenCalled();
        });

        it('says in the singular that one unanswered question counts as incorrect', () => {
            show(examOf(['q1-a', null]));

            click('Finish exam');

            expect(screen.getByRole('dialog')).toHaveTextContent('1 question is unanswered. It counts as incorrect.');
        });

        it('asks also when everything is answered and saved', () => {
            show(examOf(['q1-a', 'q2-a']));

            click('Finish exam');

            expect(screen.getByRole('dialog')).toHaveTextContent('Every question has an answer.');
        });

        it('continues, with nothing stored or lost, when the person keeps going', () => {
            show(examOf([null, null]));
            fireEvent.click(screen.getByLabelText('B. Option b of q1'));
            click('Finish exam');

            click('Keep going');

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(finishQuiz).not.toHaveBeenCalled();
            expect(submitAnswer).not.toHaveBeenCalled();
            expect(screen.getByLabelText('B. Option b of q1')).toBeChecked();
        });

        it('continues when the dialog is closed the way Escape closes it', () => {
            show(examOf([null, null]));
            click('Finish exam');

            // Escape makes the browser close the dialog, which is what this does in jsdom.
            act(() => screen.getByRole('dialog').closest('dialog')?.close());

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(finishQuiz).not.toHaveBeenCalled();
        });

        it('finishes when confirmed, as the person did it, and does not save unsaved selections', async () => {
            show(examOf([null, null]));
            fireEvent.click(screen.getByLabelText('B. Option b of q1'));
            click('Finish exam');

            fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finish now' }));

            await waitFor(() => expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1' }));
            expect(submitAnswer).not.toHaveBeenCalled();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('finishes by itself when the time runs out while the question is open, and closes it', async () => {
            vi.useFakeTimers();
            show(examOf([null, null], 2500));
            await act(async () => {
                await vi.advanceTimersByTimeAsync(10);
            });
            click('Finish exam');
            expect(screen.getByRole('dialog')).toBeInTheDocument();

            await runOutTheClock();

            expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1', automatic: true });
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('refreshes the page because of the finish, not only because it opened', async () => {
            show(examOf([null, null]));
            await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
            click('Finish exam');

            click('Finish now');

            await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2));
        });

        it('refreshes the page after the automatic finish too', async () => {
            vi.useFakeTimers();
            show(examOf([null, null], 1500));
            expect(router.refresh).toHaveBeenCalledTimes(1);

            await runOutTheClock();

            expect(finishQuiz).toHaveBeenCalledTimes(1);
            expect(router.refresh).toHaveBeenCalledTimes(2);
        });

        it('tries the automatic finish again at once from "Finish exam" when the time is up and it keeps failing, and never asks', async () => {
            vi.useFakeTimers();
            finishQuiz.mockResolvedValue({ ok: false, code: 'invalid', message: 'The server is busy.' });
            show(examOf([null, null], 1500));
            await runOutTheClock();
            const calls = finishQuiz.mock.calls.length;
            expect(calls).toBeGreaterThan(0);

            click('Finish exam');
            await act(async () => {
                await vi.advanceTimersByTimeAsync(0);
            });

            expect(finishQuiz).toHaveBeenCalledTimes(calls + 1);
            expect(finishQuiz).toHaveBeenLastCalledWith({ attemptId: 'attempt-1', automatic: true });
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('does not ask by itself later if the clock is read again after the retry', async () => {
            vi.useFakeTimers();
            finishQuiz.mockResolvedValue({ ok: false, code: 'invalid', message: 'The server is busy.' });
            show(examOf([null, null], 1500));
            await runOutTheClock();
            click('Finish exam');
            await act(async () => {
                await vi.advanceTimersByTimeAsync(10_000);
            });

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('does not ask when the time runs out with no question open', async () => {
            vi.useFakeTimers();
            show(examOf([null, null], 1500));

            await runOutTheClock();

            expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1', automatic: true });
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });
});
