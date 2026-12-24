import type { JSX } from 'react';
import type { MeProgressResponseDto } from '@/types/progress';

type ProgressWidgetsProps = {
    progress: MeProgressResponseDto;
    recentAttemptsLimit?: number;
};

export const ProgressWidgets = ({ progress, recentAttemptsLimit = 5 }: ProgressWidgetsProps): JSX.Element => {
    const displayedAttempts = progress.recentAttempts.slice(0, recentAttemptsLimit);
    const latestWindow = displayedAttempts.slice(0, 3);
    const previousWindow = displayedAttempts.slice(3, 6);

    const getAverageScore = (attempts: Array<{ scorePercent: number }>) => {
        if (attempts.length === 0) {
            return null;
        }

        return Math.round(attempts.reduce((total, attempt) => total + attempt.scorePercent, 0) / attempts.length);
    };

    const latestAverage = getAverageScore(latestWindow);
    const previousAverage = getAverageScore(previousWindow);

    let trendLabel = 'Not enough attempts to calculate trend yet.';
    if (latestAverage !== null && previousAverage !== null) {
        const delta = latestAverage - previousAverage;
        if (delta > 0) {
            trendLabel = `Up ${delta}% vs previous window`;
        } else if (delta < 0) {
            trendLabel = `Down ${Math.abs(delta)}% vs previous window`;
        } else {
            trendLabel = 'Stable vs previous window';
        }
    }

    return (
        <section className="space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
                <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Completed attempts
                    </p>
                    <p className="mt-1 text-2xl font-semibold">{progress.summary.attemptsCompleted}</p>
                </article>
                <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Questions answered
                    </p>
                    <p className="mt-1 text-2xl font-semibold">{progress.summary.questionsAnswered}</p>
                </article>
                <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Correct answers
                    </p>
                    <p className="mt-1 text-2xl font-semibold">{progress.summary.correctAnswers}</p>
                </article>
                <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Accuracy
                    </p>
                    <p className="mt-1 text-2xl font-semibold text-blue-700 dark:text-blue-300">
                        {progress.summary.accuracyPercent}%
                    </p>
                </article>
                <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50 md:col-span-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Trend (recent window)
                    </p>
                    <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">{trendLabel}</p>
                    {latestAverage !== null ? (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Latest avg: {latestAverage}%
                            {previousAverage !== null ? ` · Previous avg: ${previousAverage}%` : ''}
                        </p>
                    ) : null}
                </article>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Recent attempts
                    </h2>
                    {progress.recentAttempts.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No completed attempts yet.</p>
                    ) : (
                        <ul className="mt-3 space-y-2">
                            {displayedAttempts.map((attempt) => (
                                <li
                                    key={attempt.attemptId}
                                    className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-sm dark:border-slate-700/70 dark:bg-slate-800/60"
                                >
                                    <p className="font-medium">
                                        {attempt.mode} · {attempt.correctCount}/{attempt.totalQuestions} ·{' '}
                                        {attempt.scorePercent}%
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Finished {new Date(attempt.finishedAt).toLocaleString()}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Accuracy by domain
                    </h2>
                    {progress.domainPerformance.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No domain stats yet.</p>
                    ) : (
                        <ul className="mt-3 space-y-2">
                            {progress.domainPerformance.map((domain) => (
                                <li
                                    key={domain.domainId}
                                    className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-sm dark:border-slate-700/70 dark:bg-slate-800/60"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-medium">{domain.domainTitle}</p>
                                        <p className="text-blue-700 dark:text-blue-300">{domain.accuracyPercent}%</p>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        {domain.correctCount}/{domain.answeredCount} correct
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </section>
    );
};
