import { act, renderHook, waitFor } from '@testing-library/react';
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

const { finishRetryDelayMs, useQuizAttemptSession } = await import('./use-quiz-attempt-session');

const SAVED: ActionResult<AnswerResultDto> = {
    ok: true,
    data: { questionKey: 'q1', answer: withheld('q1-c'), answeredCount: 1, totalQuestions: 2 },
};
const FINISHED: ActionResult = { ok: true, data: undefined };
const CONFLICT = { ok: false, code: 'conflict', message: 'Already finished.' } as const;

// An exam whose deadline is `msFromNow` away, as the server describes it right now.
const examEndingIn = (msFromNow: number, answers: Record<string, string> = {}): ReturnType<typeof inProgress> => {
    const now = Date.now();
    return inProgress({
        mode: 'exam',
        serverTime: now,
        expiresAt: now + msFromNow,
        questions: ['q1', 'q2'].map((key) => ({
            question: questionOf(key),
            answer: answers[key] ? withheld(answers[key]) : null,
        })),
    });
};

// The attempt is built once: the countdown restarts whenever the server's snapshot changes.
const renderExamSession = (msFromNow: number, answers: Record<string, string> = {}) => {
    const attempt = examEndingIn(msFromNow, answers);
    return renderHook(() => useQuizAttemptSession(attempt));
};

// A save that stays under way until `done()`. A test must end it: React keeps later actions waiting behind one that
// never settles, which would break the tests after it.
const slowSave = (): { done: () => void } => {
    let done = (): void => undefined;
    submitAnswer.mockReturnValue(
        new Promise<ActionResult<AnswerResultDto>>((resolve) => {
            done = () => resolve(SAVED);
        }),
    );
    return { done: () => done() };
};

// Starts something that calls an action, and lets what it queued run.
const perform = (start: () => void): Promise<void> =>
    act(async () => {
        start();
        await Promise.resolve();
    });

// Lets an action that is under way finish and the screen settle.
const settled = (): Promise<void> =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
    });

beforeEach(() => {
    submitAnswer.mockReset();
    finishQuiz.mockReset();
    router.refresh.mockReset();
    router.replace.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('useQuizAttemptSession', () => {
    describe('exam mode', () => {
        it('restores saved selections without revealing feedback', async () => {
            const { result } = renderExamSession(3_600_000, { q1: 'q1-b' });

            expect(result.current).toMatchObject({
                isExam: true,
                selectedOptionIds: ['q1-b'],
                answeredCount: 1,
                isLocked: false,
                canSubmit: false,
            });
            await waitFor(() => expect(result.current.remainingSeconds).toBeGreaterThan(3500));
        });

        it('lets the user change and re-save an answer', async () => {
            submitAnswer.mockResolvedValue(SAVED);
            const { result } = renderExamSession(3_600_000, { q1: 'q1-b' });

            act(() => result.current.select('q1-c', true));
            expect(result.current.canSubmit).toBe(true);
            router.refresh.mockClear(); // the refresh when it appeared is not what is tested here
            await perform(() => result.current.submit());

            expect(submitAnswer).toHaveBeenCalledWith({
                attemptId: 'attempt-1',
                questionKey: 'q1',
                selectedOptionIds: ['q1-c'],
            });
            expect(router.refresh).toHaveBeenCalledTimes(1);
            expect(result.current.justAnswered).toBe(true);
        });

        it('cannot save an answer that is the one already saved', () => {
            const { result } = renderExamSession(3_600_000, { q1: 'q1-b' });

            act(() => result.current.select('q1-c', true));
            expect(result.current.canSubmit).toBe(true);
            act(() => result.current.select('q1-b', true));

            expect(result.current.selectedOptionIds).toEqual(['q1-b']);
            expect(result.current.canSubmit).toBe(false);
        });

        it('finishes the attempt when the countdown runs out', async () => {
            finishQuiz.mockResolvedValue(FINISHED);

            renderExamSession(-1000);

            await waitFor(() => expect(finishQuiz).toHaveBeenCalledTimes(1));
            expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1', automatic: true });
            await waitFor(() => expect(router.refresh).toHaveBeenCalled());
        });

        it('sends a finish by the person without the automatic flag', async () => {
            finishQuiz.mockResolvedValue(FINISHED);
            const { result } = renderExamSession(3_600_000);

            await perform(() => result.current.finish());

            expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1' });
        });

        it('refreshes for the real time when the server says the time is not up, and asks again only after a pause', async () => {
            vi.useFakeTimers();
            finishQuiz.mockResolvedValue({ ok: false, code: 'conflict', message: 'The time is not up yet.' });

            // The device clock jumped ahead: the countdown says zero while the server's deadline is still to come.
            const { result } = renderExamSession(-1000);
            const advance = (ms: number) =>
                act(async () => {
                    await vi.advanceTimersByTimeAsync(ms);
                });

            await advance(1);
            expect(finishQuiz).toHaveBeenCalledTimes(1);
            expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1', automatic: true });
            expect(router.refresh).toHaveBeenCalledTimes(2); // once when the page appeared, once for the conflict
            expect(result.current.error).toBeNull();
            await advance(1500);
            expect(finishQuiz).toHaveBeenCalledTimes(1);
            await advance(600);
            expect(finishQuiz).toHaveBeenCalledTimes(2);
        });

        it('does not finish before the time is up', async () => {
            vi.useFakeTimers();
            renderExamSession(10_000);

            await act(async () => {
                await vi.advanceTimersByTimeAsync(9000);
            });

            expect(finishQuiz).not.toHaveBeenCalled();
            await act(async () => {
                await vi.advanceTimersByTimeAsync(1000);
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(1);
            });
            expect(finishQuiz).toHaveBeenCalledTimes(1);
        });

        it('shows the stored result, with no error, when finishing races with the server ending the exam', async () => {
            finishQuiz.mockResolvedValue(CONFLICT);
            const { result } = renderExamSession(3_600_000);

            router.refresh.mockClear();
            await perform(() => result.current.finish());

            expect(router.refresh).toHaveBeenCalledTimes(1);
            expect(result.current.error).toBeNull();
        });

        it('retries a failed automatic finish with growing pauses instead of in a tight loop', async () => {
            vi.useFakeTimers();
            finishQuiz.mockRejectedValue(new Error('connect ECONNREFUSED'));

            renderExamSession(-1000);
            const advance = (ms: number) =>
                act(async () => {
                    await vi.advanceTimersByTimeAsync(ms);
                });

            await advance(1);
            expect(finishQuiz).toHaveBeenCalledTimes(1);
            await advance(1500);
            expect(finishQuiz).toHaveBeenCalledTimes(1);
            await advance(600);
            expect(finishQuiz).toHaveBeenCalledTimes(2);
            await advance(3500);
            expect(finishQuiz).toHaveBeenCalledTimes(2);
            await advance(600);
            expect(finishQuiz).toHaveBeenCalledTimes(3);
        });
    });

    describe('topic and mixed mode', () => {
        it('shows feedback and locks a question that was answered', () => {
            const attempt = inProgress({
                mode: 'topic',
                questions: [
                    { question: questionOf('q1'), answer: revealed(['q1-a'], ['q1-a']) },
                    { question: questionOf('q2'), answer: null },
                ],
            });

            const { result } = renderHook(() => useQuizAttemptSession(attempt));

            expect(result.current).toMatchObject({ isExam: false, isLocked: true, canSubmit: false });
            expect(result.current.current.answer).toMatchObject({ isCorrect: true, explanation: 'Because.' });
            expect(result.current.remainingSeconds).toBeNull();
        });

        it('asks the server for feedback and reloads the attempt after an answer', async () => {
            submitAnswer.mockResolvedValue(SAVED);
            const { result } = renderHook(() => useQuizAttemptSession(inProgress({ mode: 'topic' })));

            act(() => result.current.select('q1-a', true));
            router.refresh.mockClear();
            await perform(() => result.current.submit());

            expect(submitAnswer).toHaveBeenCalledTimes(1);
            expect(router.refresh).toHaveBeenCalledTimes(1);
        });

        // What the server says once `key` has been answered with `optionId`.
        const answeredWith = (optionId: string): ReturnType<typeof inProgress> =>
            inProgress({
                mode: 'topic',
                questions: [
                    { question: questionOf('q1'), answer: revealed([optionId], ['q1-a']) },
                    { question: questionOf('q2'), answer: null },
                ],
            });

        it('shows what was stored, not a later click, once the answer being sent has arrived', async () => {
            const saving = slowSave();
            const { result, rerender } = renderHook((attempt) => useQuizAttemptSession(attempt), {
                initialProps: inProgress({ mode: 'topic' }),
            });
            act(() => result.current.select('q1-a', true));
            await perform(() => result.current.submit());
            act(() => result.current.select('q1-b', true));

            saving.done();
            await settled();
            rerender(answeredWith('q1-a'));

            expect(result.current).toMatchObject({ isLocked: true, selectedOptionIds: ['q1-a'] });
        });

        it('shows what another tab stored, not the selection made here', () => {
            const { result, rerender } = renderHook((attempt) => useQuizAttemptSession(attempt), {
                initialProps: inProgress({ mode: 'mixed' }),
            });
            act(() => result.current.select('q1-b', true));

            rerender(answeredWith('q1-c'));

            expect(result.current).toMatchObject({ isLocked: true, selectedOptionIds: ['q1-c'] });
        });

        it('keeps one option for a single-choice question', () => {
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));

            act(() => result.current.select('q1-a', true));
            act(() => result.current.select('q1-b', true));

            expect(result.current.selectedOptionIds).toEqual(['q1-b']);
        });
    });

    describe('multiple choice', () => {
        const multi = (): ReturnType<typeof inProgress> =>
            inProgress({ questions: [{ question: questionOf('q1', 'multi'), answer: null }] });

        it('cannot be submitted with fewer than two options', () => {
            const { result } = renderHook(() => useQuizAttemptSession(multi()));

            expect(result.current.canSubmit).toBe(false);
            act(() => result.current.select('q1-a', true));
            expect(result.current.canSubmit).toBe(false);
            act(() => result.current.select('q1-b', true));
            expect(result.current.canSubmit).toBe(true);
            act(() => result.current.select('q1-b', false));
            expect(result.current.canSubmit).toBe(false);
        });

        it('does not call the action for a selection that cannot be submitted', async () => {
            const { result } = renderHook(() => useQuizAttemptSession(multi()));

            act(() => result.current.select('q1-a', true));
            await perform(() => result.current.submit());

            expect(submitAnswer).not.toHaveBeenCalled();
        });
    });

    describe('while an action is running', () => {
        it('ignores a second submit and disables the buttons', async () => {
            const saving = slowSave();
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));

            await perform(() => {
                result.current.submit();
                result.current.submit();
            });

            expect(submitAnswer).toHaveBeenCalledTimes(1);
            expect(result.current).toMatchObject({ isPending: true, isSubmitting: true, canSubmit: false });

            saving.done();
            await settled();
            expect(result.current.isPending).toBe(false);
        });

        it('ignores finishing while an answer is being saved', async () => {
            const saving = slowSave();
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));

            await perform(() => {
                result.current.submit();
                result.current.finish();
            });

            expect(finishQuiz).not.toHaveBeenCalled();

            saving.done();
            await settled();
        });
    });

    describe('when the action fails', () => {
        it('sends a signed-out user to the login page', async () => {
            submitAnswer.mockResolvedValue({ ok: false, code: 'signed_out', message: 'Log in.' });
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));

            router.refresh.mockClear();
            await perform(() => result.current.submit());

            expect(router.replace).toHaveBeenCalledWith('/auth/login');
            expect(router.refresh).not.toHaveBeenCalled();
        });

        it('shows the stored attempt, with no error, when answering races with the exam ending', async () => {
            submitAnswer.mockResolvedValue(CONFLICT);
            const { result } = renderExamSession(3_600_000);
            act(() => result.current.select('q1-a', true));

            router.refresh.mockClear();
            await perform(() => result.current.submit());

            expect(router.refresh).toHaveBeenCalledTimes(1);
            expect(result.current.error).toBeNull();
            expect(router.replace).not.toHaveBeenCalled();
        });

        it('shows what the server refused with and keeps the selection', async () => {
            submitAnswer.mockResolvedValue({ ok: false, code: 'invalid', message: 'Pick two options.' });
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));

            await perform(() => result.current.submit());

            expect(result.current.error).toBe('Pick two options.');
            expect(result.current.selectedOptionIds).toEqual(['q1-a']);
        });

        it('shows a general message for an unexpected error and keeps the selections', async () => {
            submitAnswer.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1:5432'));
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));

            await perform(() => result.current.submit());
            await settled();

            expect(result.current.error).toBe('Something went wrong. Please try again.');
            expect(result.current.error).not.toContain('ECONNREFUSED');
            expect(result.current.selectedOptionIds).toEqual(['q1-a']);
            expect(result.current.canSubmit).toBe(true);
        });

        it('lets the person try again after a failure', async () => {
            submitAnswer.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(SAVED);
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));

            await perform(() => result.current.submit());
            await settled();
            await perform(() => result.current.submit());

            expect(submitAnswer).toHaveBeenCalledTimes(2);
            expect(result.current.error).toBeNull();
        });
    });

    describe('what an exam knows about each question', () => {
        const statuses = (states: { stored: boolean; unsaved: boolean }[]): string[] =>
            states.map(({ stored, unsaved }) => (unsaved ? 'unsaved' : stored ? 'answered' : 'unanswered'));

        it('marks the question left with a selection as unsaved, and the selection is still there on return', () => {
            const { result } = renderExamSession(3_600_000, { q2: 'q2-a' });

            act(() => result.current.select('q1-b', true));
            act(() => result.current.goTo(1));

            expect(statuses(result.current.states)).toEqual(['unsaved', 'answered']);
            expect(result.current.counts).toEqual({ unanswered: 1, unsaved: 1 });

            act(() => result.current.goTo(0));
            expect(result.current.selectedOptionIds).toEqual(['q1-b']);
        });

        it('does not count an unsaved selection as an answered question', () => {
            const { result } = renderExamSession(3_600_000);

            act(() => result.current.select('q1-b', true));

            expect(result.current.answeredCount).toBe(0);
            expect(result.current.counts).toEqual({ unanswered: 2, unsaved: 1 });
        });

        it('marks an answered question as unsaved when its selection is changed, and as answered when it is changed back', () => {
            const { result } = renderExamSession(3_600_000, { q1: 'q1-b' });

            act(() => result.current.select('q1-c', true));
            expect(statuses(result.current.states)).toEqual(['unsaved', 'unanswered']);

            act(() => result.current.select('q1-b', true));
            expect(statuses(result.current.states)).toEqual(['answered', 'unanswered']);
        });

        it('shows nothing as unsaved in a practice quiz, which has no unsaved answers', () => {
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));

            act(() => result.current.select('q1-a', true));

            expect(result.current.counts).toEqual({ unanswered: 2, unsaved: 0 });
        });
    });

    describe('an error from saving', () => {
        it('knows which question could not be saved, also when the person has moved on by the time it arrives', async () => {
            let fail = (): void => undefined;
            submitAnswer.mockReturnValue(
                new Promise<ActionResult<AnswerResultDto>>((resolve) => {
                    fail = () => resolve({ ok: false, code: 'invalid', message: 'That did not work.' });
                }),
            );
            const { result } = renderExamSession(3_600_000);
            act(() => result.current.select('q1-a', true));
            await perform(() => result.current.submit());

            act(() => result.current.goTo(1));
            await act(async () => {
                fail();
                await new Promise((resolve) => setTimeout(resolve, 20));
            });

            expect(result.current.error).toBe('That did not work.');
            expect(result.current.errorQuestionIndex).toBe(0);
            expect(result.current.currentIndex).toBe(1);
        });

        it('belongs to no question when it is about finishing', async () => {
            finishQuiz.mockResolvedValue({ ok: false, code: 'invalid', message: 'Could not finish.' });
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));

            await perform(() => result.current.finish());
            await settled();

            expect(result.current.error).toBe('Could not finish.');
            expect(result.current.errorQuestionIndex).toBeNull();
        });
    });

    describe('after finishing', () => {
        it('asks for the attempt as the server has it because of the finish, not only because the screen opened', async () => {
            finishQuiz.mockResolvedValue(FINISHED);
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            expect(router.refresh).toHaveBeenCalledTimes(1); // when it appeared

            await perform(() => result.current.finish());
            await settled();

            expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1' });
            expect(router.refresh).toHaveBeenCalledTimes(2);
        });

        it('does the same after the automatic finish', async () => {
            finishQuiz.mockResolvedValue(FINISHED);

            renderExamSession(-1000);

            await waitFor(() => expect(finishQuiz).toHaveBeenCalledWith({ attemptId: 'attempt-1', automatic: true }));
            await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2));
        });

        it('lets the person try the automatic finish again at once while the time is up and it keeps failing', async () => {
            finishQuiz.mockRejectedValue(new Error('down'));
            const { result } = renderExamSession(-1000);
            await waitFor(() => expect(finishQuiz).toHaveBeenCalledTimes(1));
            await settled();

            await perform(() => result.current.retryAutoFinish());

            expect(finishQuiz).toHaveBeenCalledTimes(2);
            expect(finishQuiz).toHaveBeenLastCalledWith({ attemptId: 'attempt-1', automatic: true });
        });
    });

    describe('moving between questions', () => {
        it('opens the other question, remembers unsaved selections and clamps at the ends', () => {
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            expect(result.current.hasNavigated).toBe(false);

            act(() => result.current.select('q1-a', true));
            act(() => result.current.goTo(1));
            expect(result.current).toMatchObject({ currentIndex: 1, hasNavigated: true, selectedOptionIds: [] });
            act(() => result.current.goTo(5));
            expect(result.current.currentIndex).toBe(1);
            act(() => result.current.goTo(-3));

            expect(result.current).toMatchObject({ currentIndex: 0, selectedOptionIds: ['q1-a'] });
        });

        it('clears an error from the question it was about', async () => {
            submitAnswer.mockResolvedValue({ ok: false, code: 'invalid', message: 'Pick two options.' });
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));
            await perform(() => result.current.submit());
            expect(result.current.error).toBe('Pick two options.');

            act(() => result.current.goTo(1));

            expect(result.current.error).toBeNull();
        });
    });

    describe('when it comes from the page cache', () => {
        // What the server said when the page was rendered `agoMs` ago, for an exam that ends an hour after that.
        const renderedAgo = (agoMs: number, answers: Record<string, string> = {}): ReturnType<typeof inProgress> => {
            const now = Date.now();
            return { ...examEndingIn(0, answers), serverTime: now - agoMs, expiresAt: now - agoMs + 3_600_000 };
        };

        it('asks the server for a fresh attempt once, and shows the right time once it arrives', async () => {
            const cached = renderedAgo(600_000);
            const { result, rerender } = renderHook((attempt) => useQuizAttemptSession(attempt), {
                initialProps: cached,
            });
            // Until the fresh attempt arrives the cached time is shown: ten minutes too much.
            await waitFor(() => expect(result.current.remainingSeconds).toBeGreaterThan(3500));
            expect(router.refresh).toHaveBeenCalledTimes(1);

            rerender(renderedAgo(0));

            await waitFor(() => expect(result.current.remainingSeconds).toBeLessThanOrEqual(3600));
            expect(result.current.remainingSeconds).toBeGreaterThan(3590);
            expect(router.refresh).toHaveBeenCalledTimes(1);
        });

        it('refreshes a running attempt that is not an exam too', () => {
            renderHook(() => useQuizAttemptSession(inProgress()));

            expect(router.refresh).toHaveBeenCalledTimes(1);
        });

        it('keeps the selection made while the fresh attempt was on its way, and the open question', () => {
            const { result, rerender } = renderHook((attempt) => useQuizAttemptSession(attempt), {
                initialProps: renderedAgo(600_000),
            });
            act(() => result.current.goTo(1));
            act(() => result.current.select('q2-b', true));

            rerender(renderedAgo(0, { q1: 'q1-a' }));

            expect(result.current).toMatchObject({
                currentIndex: 1,
                selectedOptionIds: ['q2-b'],
                answeredCount: 1,
            });
        });

        it('does not disable anything while it refreshes', () => {
            const { result } = renderHook(() => useQuizAttemptSession(inProgress()));
            act(() => result.current.select('q1-a', true));

            expect(result.current).toMatchObject({ isPending: false, canSubmit: true });
        });
    });
});

describe('finishRetryDelayMs', () => {
    it('is immediate first, then doubles from 2 s up to a minute', () => {
        expect([0, 1, 2, 3, 4, 5, 6, 7, 20].map(finishRetryDelayMs)).toEqual([
            0, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000, 60_000,
        ]);
    });
});
