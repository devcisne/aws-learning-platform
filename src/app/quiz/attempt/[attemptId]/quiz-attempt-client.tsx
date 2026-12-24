'use client';

import Link from 'next/link';
import type { JSX } from 'react';
import { ExamCountdown } from './exam-countdown';
import { QuizQuestionCard } from './quiz-question-card';
import { QuizSummary } from './quiz-summary';
import { useQuizAttemptSession } from './use-quiz-attempt-session';

type QuizAttemptClientProps = {
    attemptId: string;
};

export const QuizAttemptClient = ({ attemptId }: QuizAttemptClientProps): JSX.Element => {
    const {
        state: { status, isLoading, bootstrapError, actionError, payload, finishSummary },
        view: {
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
            isSubmitting,
            isFinishing,
        },
        actions: { setCurrentIndex, setSelection, submitCurrentAnswer, finishAttempt },
    } = useQuizAttemptSession(attemptId);

    const error = bootstrapError ?? actionError;
    const submitLabel = isExam
        ? isSubmitting
            ? 'Saving...'
            : isQuestionAnswered && !canSubmit
              ? 'Saved'
              : 'Save answer'
        : isSubmitting
          ? 'Submitting...'
          : isQuestionAnswered
            ? 'Answered'
            : 'Submit answer';

    if (isLoading) {
        return (
            <main className="app-shell">
                <div className="glass-card p-6 md:p-8">
                    <p className="text-sm text-slate-600 dark:text-slate-300">Loading quiz attempt...</p>
                </div>
            </main>
        );
    }

    if (finishSummary) {
        return <QuizSummary summary={finishSummary} />;
    }

    if (error) {
        return (
            <main className="app-shell">
                <div className="glass-card p-6 md:p-8">
                    <p className="rounded-xl border border-red-300/70 bg-red-50/70 px-3 py-2 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">
                        {error}
                    </p>
                    <Link href="/quiz/start" className="mt-3 inline-block text-sm text-blue-600 hover:underline">
                        Start a new quiz →
                    </Link>
                </div>
            </main>
        );
    }

    if (!payload || payload.questions.length === 0) {
        return (
            <main className="app-shell">
                <div className="glass-card p-6 md:p-8">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        No questions available for this attempt.
                    </p>
                </div>
            </main>
        );
    }

    if (!question) {
        return (
            <main className="app-shell">
                <div className="glass-card p-6 md:p-8">
                    <p className="text-sm text-slate-600 dark:text-slate-300">Question not available.</p>
                </div>
            </main>
        );
    }

    return (
        <main className="app-shell">
            <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                ← Back to quiz start
            </Link>

            <section className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">Quiz Attempt</h1>
                <p className="page-subtitle">
                    Attempt {payload.attempt.id} · {payload.attempt.mode} · {payload.attempt.totalQuestions} question(s)
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                    <p className="inline-flex rounded-full border border-blue-200/70 bg-blue-50/70 px-2.5 py-1 text-xs font-medium text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">
                        Question {currentIndex + 1} of {totalQuestions}
                    </p>
                    {isExam ? (
                        <p className="inline-flex rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700/70 dark:bg-slate-900/50 dark:text-slate-300">
                            {answeredCount} of {totalQuestions} answered
                        </p>
                    ) : null}
                    {remainingSeconds !== null ? <ExamCountdown remainingSeconds={remainingSeconds} /> : null}
                </div>
                {isExam ? (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        Exam mode: answers are checked when the exam ends. You can change a saved answer until then.
                    </p>
                ) : null}

                {status === 'unauthenticated' ? (
                    <p className="mt-3 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                        Please{' '}
                        <Link href="/auth/login" className="underline">
                            log in
                        </Link>{' '}
                        to submit and finish this attempt.
                    </p>
                ) : null}

                <QuizQuestionCard
                    question={question}
                    selectedOptionIds={selectedOptionIds}
                    questionFeedback={questionFeedback}
                    isQuestionLocked={isQuestionLocked}
                    answeredCount={answeredCount}
                    totalQuestions={totalQuestions}
                    onSelect={setSelection}
                />

                {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

                <div className="mt-5 flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => void submitCurrentAnswer()}
                        disabled={isSubmitting || !canSubmit || status !== 'authenticated'}
                        className="btn-primary"
                    >
                        {submitLabel}
                    </button>

                    <button
                        type="button"
                        onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
                        disabled={currentIndex === 0}
                        className="btn-secondary"
                    >
                        Previous
                    </button>

                    <button
                        type="button"
                        onClick={() => setCurrentIndex((index) => Math.min(totalQuestions - 1, index + 1))}
                        disabled={currentIndex >= totalQuestions - 1}
                        className="btn-secondary"
                    >
                        Next
                    </button>

                    <button
                        type="button"
                        onClick={() => void finishAttempt()}
                        disabled={isFinishing || status !== 'authenticated'}
                        className="btn-danger"
                    >
                        {isFinishing ? 'Finishing...' : 'Finish attempt'}
                    </button>
                </div>
            </section>
        </main>
    );
};
