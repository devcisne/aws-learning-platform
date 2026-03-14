'use client';

import {
    FinishQuizAttemptResponseDto,
    GetQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@aws-learning-platform/types';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError, finishQuizAttempt, getQuizAttempt, submitQuizAttemptAnswer } from '@/lib/quiz-api';

const QuizAttemptPage = () => {
    const params = useParams<{ attemptId: string }>();
    const attemptId = params.attemptId;
    const { authedFetch, status } = useAuth();

    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [payload, setPayload] = useState<GetQuizAttemptResponseDto | null>(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedOptionIdsByQuestionId, setSelectedOptionIdsByQuestionId] = useState<Record<string, string[]>>({});
    const [answerFeedbackByQuestionId, setAnswerFeedbackByQuestionId] = useState<
        Record<string, SubmitQuizAttemptAnswerResponseDto>
    >({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isFinishing, setIsFinishing] = useState(false);
    const [finishSummary, setFinishSummary] = useState<FinishQuizAttemptResponseDto | null>(null);

    useEffect(() => {
        if (status === 'loading') {
            return;
        }

        const run = async () => {
            try {
                const attemptPayload = await getQuizAttempt(attemptId, authedFetch);
                setPayload(attemptPayload);
            } catch (loadError) {
                if (loadError instanceof ApiError) {
                    setError(loadError.message);
                } else {
                    setError(loadError instanceof Error ? loadError.message : 'Failed to load attempt');
                }
            } finally {
                setIsLoading(false);
            }
        };

        void run();
    }, [attemptId, authedFetch, status]);

    if (isLoading) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <p className="text-sm text-gray-600">Loading quiz attempt...</p>
            </main>
        );
    }

    if (error) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <p className="text-sm text-red-600">{error}</p>
                <Link href="/quiz/start" className="mt-3 inline-block text-blue-600 hover:underline">
                    Start a new quiz →
                </Link>
            </main>
        );
    }

    if (!payload || payload.questions.length === 0) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <p className="text-sm text-gray-600">No questions available for this attempt.</p>
            </main>
        );
    }

    const totalQuestions = payload.questions.length;
    const question = payload.questions[currentIndex];
    const selectedOptionIds = selectedOptionIdsByQuestionId[question.id] ?? [];
    const questionFeedback = answerFeedbackByQuestionId[question.id];
    const isQuestionAnswered = Boolean(questionFeedback);

    const setSelection = (optionId: string, checked: boolean) => {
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
    };

    const handleSubmitAnswer = async () => {
        if (status !== 'authenticated') {
            setError('You need to log in first.');
            return;
        }

        if (selectedOptionIds.length === 0) {
            setError('Select at least one option before submitting.');
            return;
        }

        setError(null);
        setIsSubmitting(true);

        try {
            const feedback = await submitQuizAttemptAnswer(
                attemptId,
                {
                    questionId: question.id,
                    selectedOptionIds,
                },
                authedFetch,
            );

            setAnswerFeedbackByQuestionId((previous) => ({
                ...previous,
                [question.id]: feedback,
            }));
        } catch (submitError) {
            if (submitError instanceof ApiError) {
                setError(submitError.message);
            } else {
                setError(submitError instanceof Error ? submitError.message : 'Failed to submit answer');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleFinish = async () => {
        if (status !== 'authenticated') {
            setError('You need to log in first.');
            return;
        }

        setError(null);
        setIsFinishing(true);

        try {
            const summary = await finishQuizAttempt(attemptId, authedFetch);
            setFinishSummary(summary);
        } catch (finishError) {
            if (finishError instanceof ApiError) {
                setError(finishError.message);
            } else {
                setError(finishError instanceof Error ? finishError.message : 'Failed to finish quiz attempt');
            }
        } finally {
            setIsFinishing(false);
        }
    };

    if (finishSummary) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                    ← Back to quiz start
                </Link>

                <h1 className="mt-3 text-2xl font-semibold">Quiz Summary</h1>
                <p className="mt-1 text-sm text-gray-600">
                    Score: {finishSummary.summary.correctCount}/{finishSummary.attempt.totalQuestions} ({finishSummary.summary.scorePercent}%)
                </p>

                <div className="mt-6 space-y-4">
                    {finishSummary.review.map((entry, index) => (
                        <article key={entry.questionId} className="rounded-lg border p-4">
                            <p className="text-xs text-gray-500">Q{index + 1}</p>
                            <h2 className="mt-1 text-base font-medium">{entry.prompt}</h2>
                            <p className={`mt-2 text-sm ${entry.isCorrect ? 'text-emerald-700' : 'text-red-700'}`}>
                                {entry.isCorrect ? 'Correct' : 'Incorrect'}
                            </p>
                            <p className="mt-2 text-sm text-gray-700">{entry.explanation}</p>
                        </article>
                    ))}
                </div>
            </main>
        );
    }

    return (
        <main className="mx-auto max-w-4xl p-6">
            <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                ← Back to quiz start
            </Link>

            <h1 className="mt-3 text-2xl font-semibold">Quiz Attempt</h1>
            <p className="mt-1 text-sm text-gray-600">
                Attempt {payload.attempt.id} · {payload.attempt.mode} · {payload.attempt.totalQuestions} question(s)
            </p>
            <p className="mt-1 text-sm text-gray-600">
                Question {currentIndex + 1} of {totalQuestions}
            </p>

            {status === 'unauthenticated' ? (
                <p className="mt-2 text-sm text-amber-700">
                    Please <Link href="/auth/login" className="underline">log in</Link> to submit and finish this attempt.
                </p>
            ) : null}

            <article className="mt-6 rounded-lg border p-4">
                <p className="text-xs text-gray-500">
                    {question.questionType} · {question.difficulty}
                </p>
                <h2 className="mt-2 text-base font-medium">{question.prompt}</h2>

                <ul className="mt-3 space-y-2">
                    {question.options.map((option) => {
                        const isSelected = selectedOptionIds.includes(option.id);
                        const isCorrectOption = questionFeedback?.correctOptionIds.includes(option.id) ?? false;
                        const isWrongSelected = Boolean(questionFeedback) && isSelected && !isCorrectOption;

                        return (
                            <li key={option.id} className="rounded border px-3 py-2 text-sm">
                                <label className="flex cursor-pointer items-start gap-2">
                                    <input
                                        type={question.questionType === 'single' ? 'radio' : 'checkbox'}
                                        name={question.id}
                                        checked={isSelected}
                                        disabled={isQuestionAnswered}
                                        onChange={(event) => setSelection(option.id, event.target.checked)}
                                    />
                                    <span>
                                        {option.sortOrder}. {option.content}
                                        {questionFeedback
                                            ? isCorrectOption
                                                ? <span className="ml-2 text-emerald-700">✓ correct</span>
                                                : isWrongSelected
                                                    ? <span className="ml-2 text-red-700">✕ selected</span>
                                                    : null
                                            : null}
                                    </span>
                                </label>
                            </li>
                        );
                    })}
                </ul>

                {questionFeedback ? (
                    <div className="mt-4 rounded border bg-gray-50 p-3 text-sm">
                        <p className={questionFeedback.isCorrect ? 'text-emerald-700' : 'text-red-700'}>
                            {questionFeedback.isCorrect ? 'Correct answer' : 'Incorrect answer'}
                        </p>
                        <p className="mt-1 text-gray-700">{questionFeedback.explanation}</p>
                        <p className="mt-1 text-xs text-gray-500">
                            Progress: {questionFeedback.progress.answeredCount}/{questionFeedback.progress.totalQuestions}
                        </p>
                    </div>
                ) : null}
            </article>

            {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

            <div className="mt-4 flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={handleSubmitAnswer}
                    disabled={
                        isSubmitting
                        || isQuestionAnswered
                        || status !== 'authenticated'
                    }
                    className="rounded bg-black px-4 py-2 text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {isSubmitting ? 'Submitting...' : isQuestionAnswered ? 'Answered' : 'Submit answer'}
                </button>

                <button
                    type="button"
                    onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
                    disabled={currentIndex === 0}
                    className="rounded border px-4 py-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    Previous
                </button>

                <button
                    type="button"
                    onClick={() => setCurrentIndex((index) => Math.min(totalQuestions - 1, index + 1))}
                    disabled={currentIndex >= totalQuestions - 1}
                    className="rounded border px-4 py-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    Next
                </button>

                <button
                    type="button"
                    onClick={handleFinish}
                    disabled={isFinishing || status !== 'authenticated'}
                    className="rounded border border-red-600 px-4 py-2 text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {isFinishing ? 'Finishing...' : 'Finish attempt'}
                </button>
            </div>
        </main>
    );
};

export default QuizAttemptPage;
