import Link from 'next/link';
import type { JSX } from 'react';
import { attemptPath } from '@/server/paths';
import { trendOf } from '@/server/progress/trend';
import type { Progress } from '@/server/progress/types';
import { LocalTime } from './local-time';

type ProgressWidgetsProps = {
    progress: Progress;
};

export const ProgressWidgets = ({ progress }: ProgressWidgetsProps): JSX.Element => {
    const { label: trendLabel, latestAverage, previousAverage } = trendOf(progress.recentAttempts);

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
                            {progress.recentAttempts.map((attempt) => (
                                <li
                                    key={attempt.attemptId}
                                    className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-sm dark:border-slate-700/70 dark:bg-slate-800/60"
                                >
                                    <p className="font-medium">
                                        <Link
                                            href={attemptPath(attempt.attemptId)}
                                            className="text-blue-700 hover:underline focus-visible:underline dark:text-blue-300"
                                        >
                                            {attempt.mode} · {attempt.correctCount}/{attempt.totalQuestions} ·{' '}
                                            {attempt.scorePercent}%<span className="sr-only"> (view summary)</span>
                                        </Link>
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Finished <LocalTime at={attempt.finishedAt} />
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
                                    key={domain.domainSlug}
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
