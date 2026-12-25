'use client';

import Link from 'next/link';
import type { JSX } from 'react';
import type { AttemptDto } from '@/server/quiz/dto';
import { ExamCountdown } from './exam-countdown';
import { QuizQuestionCard } from './quiz-question-card';
import { QuizSummary } from './quiz-summary';
import { useQuizAttemptSession } from './use-quiz-attempt-session';

type QuizAttemptClientProps = {
    attempt: AttemptDto;
    // Who is signed in, built on the server by the page.
    authBar: JSX.Element;
};

export const QuizAttemptClient = ({ attempt, authBar }: QuizAttemptClientProps): JSX.Element => {
    const session = useQuizAttemptSession(attempt);

    // Whatever else happened, an attempt that has ended shows its summary, never a question.
    if (attempt.status === 'completed') {
        return <QuizSummary attempt={attempt} authBar={authBar} />;
    }

    const { isExam, currentIndex, totalQuestions, current } = session;
    const submitLabel = isExam
        ? session.isSubmitting
            ? 'Saving...'
            : current.answer && !session.canSubmit
              ? 'Saved'
              : 'Save answer'
        : session.isSubmitting
          ? 'Submitting...'
          : current.answer
            ? 'Answered'
            : 'Submit answer';

    return (
        <main className="app-shell">
            {/* At the top, away from the answer buttons, as on every other page. */}
            <div className="mb-3">{authBar}</div>
            <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                ← Back to quiz start
            </Link>

            <section className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">Quiz Attempt</h1>
                <p className="page-subtitle">
                    {attempt.mode} · {totalQuestions} question(s)
                </p>
                {isExam ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                        <p className="inline-flex rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700/70 dark:bg-slate-900/50 dark:text-slate-300">
                            {session.answeredCount} of {totalQuestions} answered
                        </p>
                        {session.remainingSeconds !== null ? (
                            <ExamCountdown remainingSeconds={session.remainingSeconds} />
                        ) : null}
                    </div>
                ) : null}
                {isExam ? (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        Exam mode: answers are checked when the exam ends. You can change a saved answer until then.
                    </p>
                ) : null}

                <QuizQuestionCard
                    key={current.question.key}
                    question={current.question}
                    index={currentIndex}
                    totalQuestions={totalQuestions}
                    answeredCount={session.answeredCount}
                    answer={current.answer}
                    selectedOptionIds={session.selectedOptionIds}
                    isLocked={session.isLocked}
                    focusHeading={session.hasNavigated}
                    focusFeedback={session.justAnswered}
                    onSelect={session.select}
                />

                {/* Always present, so a screen reader announces what is put in it. */}
                <p role="status" className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                    {isExam && session.justAnswered && current.answer ? 'Answer saved.' : ''}
                </p>
                <div role="alert">
                    {session.error ? <p className="mt-2 text-sm text-red-600">{session.error}</p> : null}
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={session.submit}
                        disabled={!session.canSubmit}
                        className="btn-primary"
                    >
                        {submitLabel}
                    </button>

                    <button
                        type="button"
                        onClick={() => session.goTo(currentIndex - 1)}
                        disabled={currentIndex === 0}
                        className="btn-secondary"
                    >
                        Previous
                    </button>

                    <button
                        type="button"
                        onClick={() => session.goTo(currentIndex + 1)}
                        disabled={currentIndex >= totalQuestions - 1}
                        className="btn-secondary"
                    >
                        Next
                    </button>

                    <button type="button" onClick={session.finish} disabled={session.isPending} className="btn-danger">
                        {session.isFinishing ? 'Finishing...' : 'Finish attempt'}
                    </button>
                </div>
            </section>
        </main>
    );
};
