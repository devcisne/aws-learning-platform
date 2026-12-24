import type { FinishQuizAttemptResponseDto, GetQuizAttemptResponseDto, QuizMode } from '@/types/quiz';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as QuizApiModule from '@/lib/quiz-api';
import { ApiError, finishQuizAttempt, getQuizAttempt, submitQuizAttemptAnswer } from '@/lib/quiz-api';
import { useQuizAttemptSession } from './use-quiz-attempt-session';

// The real authedFetch is memoized; keep the mock's identity stable across renders too.
const authedFetch = vi.fn();
vi.mock('@/lib/auth-context', () => ({
    useAuth: () => ({ authedFetch, status: 'authenticated' }),
}));

vi.mock('@/lib/quiz-api', async (importOriginal) => ({
    ...(await importOriginal<typeof QuizApiModule>()),
    getQuizAttempt: vi.fn(),
    submitQuizAttemptAnswer: vi.fn(),
    finishQuizAttempt: vi.fn(),
}));

const SERVER_TIME = new Date().toISOString();
const IN_ONE_HOUR = new Date(Date.now() + 3_600_000).toISOString();

const buildResult = (finishReason: 'manual' | 'expired'): FinishQuizAttemptResponseDto => ({
    attempt: {
        id: 'attempt-1',
        status: 'completed',
        startedAt: SERVER_TIME,
        finishedAt: SERVER_TIME,
        totalQuestions: 2,
        finishReason,
    },
    summary: { correctCount: 0, answeredCount: 1, scorePercent: 0, domainBreakdown: [] },
    review: [],
});

const buildPayload = (
    mode: QuizMode,
    overrides: Partial<GetQuizAttemptResponseDto> = {},
): GetQuizAttemptResponseDto => ({
    attempt: {
        id: 'attempt-1',
        mode,
        topicId: null,
        status: 'in_progress',
        totalQuestions: 2,
        startedAt: SERVER_TIME,
        finishedAt: null,
        finishReason: null,
        timeLimitSeconds: mode === 'exam' ? 240 : null,
        expiresAt: mode === 'exam' ? IN_ONE_HOUR : null,
    },
    questions: ['q1', 'q2'].map((id) => ({
        id,
        topicId: 'topic-1',
        questionType: 'single',
        prompt: `Prompt ${id}`,
        difficulty: 'easy',
        tags: [],
        options: ['a', 'b', 'c', 'd'].map((option, sortOrder) => ({
            id: `${id}-${option}`,
            content: option,
            sortOrder,
        })),
    })),
    progress: { answeredCount: 0, totalQuestions: 2 },
    answers: [],
    result: null,
    serverTime: SERVER_TIME,
    ...overrides,
});

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
        {children}
    </QueryClientProvider>
);

const renderSession = async () => {
    const rendered = renderHook(() => useQuizAttemptSession('attempt-1'), { wrapper });
    await waitFor(() => expect(rendered.result.current.state.isLoading).toBe(false));
    return rendered;
};

describe('useQuizAttemptSession', () => {
    beforeEach(() => {
        vi.mocked(getQuizAttempt).mockReset();
        vi.mocked(submitQuizAttemptAnswer).mockReset();
        vi.mocked(finishQuizAttempt).mockReset();
    });

    describe('exam mode', () => {
        it('restores saved selections without revealing feedback', async () => {
            vi.mocked(getQuizAttempt).mockResolvedValue(
                buildPayload('exam', {
                    answers: [{ questionId: 'q1', selectedOptionIds: ['q1-b'], feedbackWithheld: true }],
                }),
            );

            const { result } = await renderSession();

            expect(result.current.view).toMatchObject({
                isExam: true,
                selectedOptionIds: ['q1-b'],
                questionFeedback: undefined,
                answeredCount: 1,
                isQuestionLocked: false,
                canSubmit: false,
            });
            expect(result.current.view.remainingSeconds).toBeGreaterThan(3500);
        });

        it('lets the user change and re-save an answer', async () => {
            vi.mocked(getQuizAttempt).mockResolvedValue(
                buildPayload('exam', {
                    answers: [{ questionId: 'q1', selectedOptionIds: ['q1-b'], feedbackWithheld: true }],
                }),
            );
            vi.mocked(submitQuizAttemptAnswer).mockResolvedValue({
                attemptId: 'attempt-1',
                questionId: 'q1',
                selectedOptionIds: ['q1-c'],
                feedbackWithheld: true,
                progress: { answeredCount: 1, totalQuestions: 2 },
            });
            const { result } = await renderSession();

            act(() => result.current.actions.setSelection('q1-c', true));
            expect(result.current.view.canSubmit).toBe(true);

            await act(() => result.current.actions.submitCurrentAnswer());

            expect(submitQuizAttemptAnswer).toHaveBeenCalledWith(
                'attempt-1',
                { questionId: 'q1', selectedOptionIds: ['q1-c'] },
                expect.any(Function),
            );
            expect(result.current.view.canSubmit).toBe(false);
            expect(result.current.view.questionFeedback).toBeUndefined();
        });

        it('finishes the attempt when the countdown runs out', async () => {
            vi.mocked(getQuizAttempt).mockResolvedValue(
                buildPayload('exam', {
                    attempt: { ...buildPayload('exam').attempt, expiresAt: new Date(Date.now() - 1000).toISOString() },
                }),
            );
            vi.mocked(finishQuizAttempt).mockResolvedValue(buildResult('expired'));

            const { result } = await renderSession();

            await waitFor(() => expect(result.current.state.finishSummary?.attempt.finishReason).toBe('expired'));
            expect(finishQuizAttempt).toHaveBeenCalledTimes(1);
        });

        it('shows the stored result when finishing races with server-side finalization', async () => {
            vi.mocked(getQuizAttempt)
                .mockResolvedValueOnce(buildPayload('exam'))
                .mockResolvedValueOnce(
                    buildPayload('exam', {
                        attempt: { ...buildPayload('exam').attempt, status: 'completed', finishReason: 'expired' },
                        result: buildResult('expired'),
                    }),
                );
            vi.mocked(finishQuizAttempt).mockRejectedValue(new ApiError('Quiz attempt is already completed', 409));
            const { result } = await renderSession();

            await act(() => result.current.actions.finishAttempt());

            await waitFor(() => expect(result.current.state.finishSummary?.attempt.finishReason).toBe('expired'));
            expect(result.current.state.actionError).toBeNull();
        });
    });

    describe('topic mode', () => {
        it('shows feedback and locks the question after answering', async () => {
            vi.mocked(getQuizAttempt).mockResolvedValue(buildPayload('topic'));
            vi.mocked(submitQuizAttemptAnswer).mockResolvedValue({
                attemptId: 'attempt-1',
                questionId: 'q1',
                selectedOptionIds: ['q1-a'],
                feedbackWithheld: false,
                isCorrect: true,
                scoreAwarded: 1,
                correctOptionIds: ['q1-a'],
                explanation: 'Because.',
                progress: { answeredCount: 1, totalQuestions: 2 },
            });
            const { result } = await renderSession();

            expect(result.current.view.remainingSeconds).toBeNull();
            act(() => result.current.actions.setSelection('q1-a', true));
            await act(() => result.current.actions.submitCurrentAnswer());

            expect(result.current.view.questionFeedback).toMatchObject({ isCorrect: true, explanation: 'Because.' });
            expect(result.current.view).toMatchObject({ isQuestionLocked: true, canSubmit: false });
        });
    });

    it('opens a completed attempt straight to its summary', async () => {
        vi.mocked(getQuizAttempt).mockResolvedValue(
            buildPayload('mixed', {
                attempt: { ...buildPayload('mixed').attempt, status: 'completed', finishReason: 'manual' },
                result: buildResult('manual'),
            }),
        );

        const { result } = await renderSession();

        expect(result.current.state.finishSummary?.attempt.finishReason).toBe('manual');
    });
});
