'use client';

import Link from 'next/link';
import { QuizQuestionCard } from './quiz-question-card';
import { QuizSummary } from './quiz-summary';
import { useQuizAttemptSession } from './use-quiz-attempt-session';

type QuizAttemptClientProps = {
    attemptId: string;
};

export const QuizAttemptClient = ({ attemptId }: QuizAttemptClientProps) => {
    const {
        state: {
            status,
            isLoading,
            bootstrapError,
            actionError,
            payload,
            finishSummary,
        },
        view: {
            currentIndex,
            totalQuestions,
            question,
            selectedOptionIds,
            questionFeedback,
            isQuestionAnswered,
            isSubmitting,
            isFinishing,
        },
        actions: {
            setCurrentIndex,
            setSelection,
            submitCurrentAnswer,
            finishAttempt,
        },
    } = useQuizAttemptSession(attemptId);

    const error = bootstrapError ?? actionError;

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

    if (!question) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <p className="text-sm text-gray-600">Question not available.</p>
            </main>
        );
    }

    if (finishSummary) {
        return <QuizSummary summary={finishSummary} />;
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

            <QuizQuestionCard
                question={question}
                selectedOptionIds={selectedOptionIds}
                questionFeedback={questionFeedback}
                isQuestionAnswered={isQuestionAnswered}
                onSelect={setSelection}
            />

            {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

            <div className="mt-4 flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={submitCurrentAnswer}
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
                    onClick={finishAttempt}
                    disabled={isFinishing || status !== 'authenticated'}
                    className="rounded border border-red-600 px-4 py-2 text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {isFinishing ? 'Finishing...' : 'Finish attempt'}
                </button>
            </div>
        </main>
    );
};
