import {
    FinishQuizAttemptResponseDto,
    GetQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerRequestDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@aws-learning-platform/types';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError, finishQuizAttempt, getQuizAttempt, submitQuizAttemptAnswer } from '@/lib/quiz-api';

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
        currentIndex: number;
        totalQuestions: number;
        question: GetQuizAttemptResponseDto['questions'][number] | null;
        selectedOptionIds: string[];
        questionFeedback?: SubmitQuizAttemptAnswerResponseDto;
        isQuestionAnswered: boolean;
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

export const useQuizAttemptSession = (attemptId: string): UseQuizAttemptSessionResult => {
    const { authedFetch, status } = useAuth();

    const [isLoading, setIsLoading] = useState(true);
    const [bootstrapError, setBootstrapError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [payload, setPayload] = useState<GetQuizAttemptResponseDto | null>(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedOptionIdsByQuestionId, setSelectedOptionIdsByQuestionId] = useState<Record<string, string[]>>({});
    const [answerFeedbackByQuestionId, setAnswerFeedbackByQuestionId] = useState<
        Record<string, SubmitQuizAttemptAnswerResponseDto>
    >({});
    const [finishSummary, setFinishSummary] = useState<FinishQuizAttemptResponseDto | null>(null);

    useEffect(() => {
        if (status === 'loading') {
            return;
        }

        const run = async () => {
            try {
                const attemptPayload = await getQuizAttempt(attemptId, authedFetch);
                setPayload(attemptPayload);
                setBootstrapError(null);
            } catch (loadError) {
                if (loadError instanceof ApiError) {
                    setBootstrapError(loadError.message);
                } else {
                    setBootstrapError(loadError instanceof Error ? loadError.message : 'Failed to load attempt');
                }
            } finally {
                setIsLoading(false);
            }
        };

        void run();
    }, [attemptId, authedFetch, status]);

    const question = useMemo(() => {
        if (!payload || payload.questions.length === 0) {
            return null;
        }
        return payload.questions[currentIndex] ?? null;
    }, [payload, currentIndex]);

    const totalQuestions = payload?.questions.length ?? 0;
    const selectedOptionIds = useMemo(
        () => (question ? (selectedOptionIdsByQuestionId[question.id] ?? []) : []),
        [question, selectedOptionIdsByQuestionId],
    );
    const questionFeedback = useMemo(
        () => (question ? answerFeedbackByQuestionId[question.id] : undefined),
        [answerFeedbackByQuestionId, question],
    );
    const isQuestionAnswered = Boolean(questionFeedback);

    const submitAnswerMutation = useMutation({
        mutationFn: (request: SubmitQuizAttemptAnswerRequestDto) =>
            submitQuizAttemptAnswer(attemptId, request, authedFetch),
        onSuccess: (feedback) => {
            setAnswerFeedbackByQuestionId((previous) => ({
                ...previous,
                [feedback.questionId]: feedback,
            }));
        },
        onError: (submitError) => {
            if (submitError instanceof ApiError) {
                setActionError(submitError.message);
            } else {
                setActionError(submitError instanceof Error ? submitError.message : 'Failed to submit answer');
            }
        },
    });

    const finishAttemptMutation = useMutation({
        mutationFn: () => finishQuizAttempt(attemptId, authedFetch),
        onSuccess: (summary) => {
            setFinishSummary(summary);
        },
        onError: (finishError) => {
            if (finishError instanceof ApiError) {
                setActionError(finishError.message);
            } else {
                setActionError(finishError instanceof Error ? finishError.message : 'Failed to finish quiz attempt');
            }
        },
    });

    const setSelection = useCallback((optionId: string, checked: boolean) => {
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

            const next = checked
                ? [...current, optionId]
                : current.filter((id) => id !== optionId);

            return {
                ...previous,
                [question.id]: next,
            };
        });
    }, [question]);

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
        await submitAnswerMutation.mutateAsync({
            questionId: question.id,
            selectedOptionIds,
        });
    }, [question, selectedOptionIds, status, submitAnswerMutation]);

    const finishAttempt = useCallback(async () => {
        if (status !== 'authenticated') {
            setActionError('You need to log in first.');
            return;
        }

        setActionError(null);
        await finishAttemptMutation.mutateAsync();
    }, [finishAttemptMutation, status]);

    const state = {
        status,
        isLoading,
        bootstrapError,
        actionError,
        payload,
        finishSummary,
    };

    const view = {
        currentIndex,
        totalQuestions,
        question,
        selectedOptionIds,
        questionFeedback,
        isQuestionAnswered,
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
