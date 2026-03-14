import { FinishQuizAttemptResponseDto } from '@aws-learning-platform/types';
import Link from 'next/link';

type QuizSummaryProps = {
    summary: FinishQuizAttemptResponseDto;
};

export const QuizSummary = ({ summary }: QuizSummaryProps) => {
    return (
        <main className="app-shell">
            <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                ← Back to quiz start
            </Link>

            <section className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">Quiz Summary</h1>
                <p className="page-subtitle">
                    Score: {summary.summary.correctCount}/{summary.attempt.totalQuestions} ({summary.summary.scorePercent}%)
                </p>

                <div className="mt-3 inline-flex rounded-full border border-emerald-200/70 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {summary.summary.correctCount} correct out of {summary.summary.answeredCount} answered
                </div>

                <div className="mt-6 space-y-4">
                    {summary.review.map((entry, index) => (
                        <article
                            key={entry.questionId}
                            className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50"
                        >
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Q{index + 1}
                            </p>
                            <h2 className="mt-1 text-base font-semibold">{entry.prompt}</h2>
                            <p className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${entry.isCorrect ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300'}`}>
                                {entry.isCorrect ? 'Correct' : 'Incorrect'}
                            </p>
                            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{entry.explanation}</p>
                        </article>
                    ))}
                </div>
            </section>
        </main>
    );
};
