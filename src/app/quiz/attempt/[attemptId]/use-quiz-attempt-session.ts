import type {
    FinishQuizAttemptResponseDto,
    GetQuizAttemptResponseDto,
    QuizAnswerState,
    SubmitQuizAttemptAnswerRequestDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@/types/quiz';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError, finishQuizAttempt, getQuizAttempt, submitQuizAttemptAnswer } from '@/lib/quiz-api';
import { useExamCountdown } from './use-exam-countdown';

export type RevealedAnswerState = Extract<QuizAnswerState, { feedbackWithheld: false }>;

type UseQuizAttemptSessionResult = {
    state: {
        status: ReturnType<typeof useAuth>['status'];
        isLoading: boolean;
        bootstrapError: string | null;
        actionError: string | null;
        payload: GetQuizAttemptResponseDto | null;
        finishSummary: FinishQuizAttemptResponseDto | null;
    };
    view: {
        isExam: boolean;
        currentIndex: number;
        totalQuestions: number;
        answeredCount: number;
        remainingSeconds: number | null;
        question: GetQuizAttemptResponseDto['questions'][number] | null;
        selectedOptionIds: string[];
        questionFeedback?: RevealedAnswerState;
        isQuestionAnswered: boolean;
        isQuestionLocked: boolean;
        canSubmit: boolean;
        isSubmitting: boolean;
        isFinishing: boolean;
    };
    actions: {
        setCurrentIndex: (value: number | ((previous: number) => number)) => void;
        setSelection: (optionId: string, checked: boolean) => void;
        submitCurrentAnswer: () => Promise<void>;
        finishAttempt: () => Promise<void>;
    };
};

const toErrorMessage = (error: unknown, fallback: string): string =>
    error instanceof Error ? error.message : fallback;

const isSameSelection = (left: string[], right: string[]): boolean =>
    left.length === right.length && left.every((id) => right.includes(id));

const toAnswerState = (response: SubmitQuizAttemptAnswerResponseDto): QuizAnswerState =>
    response.feedbackWithheld
        ? {
              questionId: response.questionId,
              selectedOptionIds: response.selectedOptionIds,
              feedbackWithheld: true,
          }
        : {
              questionId: response.questionId,
              selectedOptionIds: response.selectedOptionIds,
              feedbackWithheld: false,
              isCorrect: response.isCorrect,
              scoreAwarded: response.scoreAwarded,
              correctOptionIds: response.correctOptionIds,
              explanation: response.explanation,
          };

const indexByQuestionId = <T extends { questionId: string }>(entries: T[]): Record<string, T> =>
    Object.fromEntries(entries.map((entry) => [entry.questionId, entry]));

export const useQuizAttemptSession = (attemptId: string): UseQuizAttemptSessionResult => {
    const { authedFetch, status } = useAuth();
    const [isLoading, setIsLoading] = useState(true);
    const [bootstrapError, setBootstrapError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [payload, setPayload] = useState<GetQuizAttemptResponseDto | null>(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedOptionIdsByQuestionId, setSelectedOptionIdsByQuestionId] = useState<Record<string, string[]>>({});
    const [answerStateByQuestionId, setAnswerStateByQuestionId] = useState<Record<string, QuizAnswerState>>({});
    const [finishSummary, setFinishSummary] = useState<FinishQuizAttemptResponseDto | null>(null);

    const applyAttemptPayload = useCallback((attemptPayload: GetQuizAttemptResponseDto) => {
        setPayload(attemptPayload);
        setAnswerStateByQuestionId(indexByQuestionId(attemptPayload.answers));
        setSelectedOptionIdsByQuestionId(
            Object.fromEntries(attemptPayload.answers.map((answer) => [answer.questionId, answer.selectedOptionIds])),
        );
        if (attemptPayload.result) {
            setFinishSummary(attemptPayload.result);
        }
    }, []);

    useEffect(() => {
        if (status === 'loading') {
            return;
        }

        const run = async () => {
            try {
                applyAttemptPayload(await getQuizAttempt(attemptId, authedFetch));
                setBootstrapError(null);
            } catch (loadError) {
                setBootstrapError(toErrorMessage(loadError, 'Failed to load attempt'));
            } finally {
                setIsLoading(false);
            }
        };

        void run();
    }, [applyAttemptPayload, attemptId, authedFetch, status]);

    // The server may have completed the attempt first (deadline passed); show its stored result.
    const recoverCompletedAttempt = useCallback(
        async (error: unknown, fallback: string): Promise<void> => {
            if (error instanceof ApiError && error.status === 409) {
                try {
                    const attemptPayload = await getQuizAttempt(attemptId, authedFetch);
                    if (attemptPayload.result) {
                        applyAttemptPayload(attemptPayload);
                        setActionError(null);
                        return;
                    }
                } catch {
                    // Fall through to the original error.
                }
            }
            setActionError(toErrorMessage(error, fallback));
        },
        [applyAttemptPayload, attemptId, authedFetch],
    );

    const isExam = payload?.attempt.mode === 'exam';

    const question = useMemo(() => {
        if (!payload || payload.questions.length === 0) {
            return null;
        }

        return payload.questions[currentIndex] ?? null;
    }, [payload, currentIndex]);

    const totalQuestions = payload?.questions.length ?? 0;
    const answeredCount = Object.keys(answerStateByQuestionId).length;

    const selectedOptionIds = useMemo(
        () => (question ? (selectedOptionIdsByQuestionId[question.id] ?? []) : []),
        [question, selectedOptionIdsByQuestionId],
    );

    const answerState = question ? answerStateByQuestionId[question.id] : undefined;
    const questionFeedback = answerState && !answerState.feedbackWithheld ? answerState : undefined;
    const isQuestionAnswered = Boolean(answerState);
    const isQuestionLocked = isQuestionAnswered && !isExam;
    const hasUnsavedChange = !answerState || !isSameSelection(answerState.selectedOptionIds, selectedOptionIds);
    const canSubmit = selectedOptionIds.length > 0 && !isQuestionLocked && hasUnsavedChange;

    const submitAnswerMutation = useMutation({
        mutationFn: (request: SubmitQuizAttemptAnswerRequestDto) =>
            submitQuizAttemptAnswer(attemptId, request, authedFetch),
        onSuccess: (response) => {
            setAnswerStateByQuestionId((previous) => ({
                ...previous,
                [response.questionId]: toAnswerState(response),
            }));
        },
        onError: (submitError) => recoverCompletedAttempt(submitError, 'Failed to submit answer'),
    });

    const finishAttemptMutation = useMutation({
        mutationFn: () => finishQuizAttempt(attemptId, authedFetch),
        onSuccess: (summary) => {
            setFinishSummary(summary);
        },
        onError: (finishError) => recoverCompletedAttempt(finishError, 'Failed to finish quiz attempt'),
    });

    const setSelection = useCallback(
        (optionId: string, checked: boolean) => {
            if (!question) {
                return;
            }

            setSelectedOptionIdsByQuestionId((previous) => {
                const current = previous[question.id] ?? [];

                if (question.questionType === 'single') {
                    return {
                        ...previous,
                        [question.id]: checked ? [optionId] : [],
                    };
                }

                const next = checked ? [...current, optionId] : current.filter((id) => id !== optionId);

                return {
                    ...previous,
                    [question.id]: next,
                };
            });
        },
        [question],
    );

    const submitCurrentAnswer = useCallback(async () => {
        if (!question) {
            return;
        }

        if (status !== 'authenticated') {
            setActionError('You need to log in first.');
            return;
        }

        if (selectedOptionIds.length === 0) {
            setActionError('Select at least one option before submitting.');
            return;
        }

        setActionError(null);
        await submitAnswerMutation
            .mutateAsync({
                questionId: question.id,
                selectedOptionIds,
            })
            .catch(() => undefined);
    }, [question, selectedOptionIds, status, submitAnswerMutation]);

    const finishAttempt = useCallback(async () => {
        if (status !== 'authenticated') {
            setActionError('You need to log in first.');
            return;
        }

        setActionError(null);
        await finishAttemptMutation.mutateAsync().catch(() => undefined);
    }, [finishAttemptMutation, status]);

    const isTimedAndRunning = isExam && payload?.attempt.status === 'in_progress' && !finishSummary;
    const { remainingSeconds } = useExamCountdown({
        expiresAt: isTimedAndRunning ? payload.attempt.expiresAt : null,
        serverTime: payload?.serverTime ?? null,
        onExpire: () => {
            if (!finishAttemptMutation.isPending) {
                void finishAttempt();
            }
        },
    });

    const state = {
        status,
        isLoading,
        bootstrapError,
        actionError,
        payload,
        finishSummary,
    };

    const view = {
        isExam,
        currentIndex,
        totalQuestions,
        answeredCount,
        remainingSeconds,
        question,
        selectedOptionIds,
        questionFeedback,
        isQuestionAnswered,
        isQuestionLocked,
        canSubmit,
        isSubmitting: submitAnswerMutation.isPending,
        isFinishing: finishAttemptMutation.isPending,
    };

    const actions = {
        setCurrentIndex,
        setSelection,
        submitCurrentAnswer,
        finishAttempt,
    };

    return {
        state,
        view,
        actions,
    };
};
