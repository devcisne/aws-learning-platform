import Link from 'next/link';
import type { JSX } from 'react';
import { attemptPath } from '@/lib/paths';
import { trendOf } from '@/server/progress/trend';
import type { Progress } from '@/server/progress/types';
import { Card } from './card';
import { LocalTime } from './local-time';
import { StatCard } from './stat-card';

type ProgressWidgetsProps = {
    progress: Progress;
};

const FIGURE_CLASS = 'mt-1 text-2xl font-semibold';
const CARD_TITLE_CLASS = 'text-sm font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400';
const ROW_CLASS =
    'rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-sm dark:border-slate-700/70 dark:bg-slate-800/60';

export const ProgressWidgets = ({ progress }: ProgressWidgetsProps): JSX.Element => {
    const { label: trendLabel, latestAverage, previousAverage } = trendOf(progress.recentAttempts);

    return (
        <section className="space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
                <StatCard label="Completed attempts">
                    <p className={FIGURE_CLASS}>{progress.summary.attemptsCompleted}</p>
                </StatCard>
                <StatCard label="Questions answered">
                    <p className={FIGURE_CLASS}>{progress.summary.questionsAnswered}</p>
                </StatCard>
                <StatCard label="Correct answers">
                    <p className={FIGURE_CLASS}>{progress.summary.correctAnswers}</p>
                </StatCard>
                <StatCard label="Accuracy">
                    <p className={`${FIGURE_CLASS} text-blue-700 dark:text-blue-300`}>
                        {progress.summary.accuracyPercent}%
                    </p>
                </StatCard>
                <StatCard label="Trend (recent window)" className="md:col-span-2">
                    <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">{trendLabel}</p>
                    {latestAverage !== null ? (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                            Latest avg: {latestAverage}%
                            {previousAverage !== null ? ` · Previous avg: ${previousAverage}%` : ''}
                        </p>
                    ) : null}
                </StatCard>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                    <h2 className={CARD_TITLE_CLASS}>Recent attempts</h2>
                    {progress.recentAttempts.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No completed attempts yet.</p>
                    ) : (
                        <ul className="mt-3 space-y-2">
                            {progress.recentAttempts.map((attempt) => (
                                <li key={attempt.attemptId} className={ROW_CLASS}>
                                    <p className="font-medium">
                                        <Link
                                            href={attemptPath(attempt.attemptId)}
                                            className="text-blue-700 hover:underline focus-visible:underline dark:text-blue-300"
                                        >
                                            {attempt.mode} · {attempt.correctCount}/{attempt.totalQuestions} ·{' '}
                                            {attempt.scorePercent}%<span className="sr-only"> (view summary)</span>
                                        </Link>
                                    </p>
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        Finished <LocalTime at={attempt.finishedAt} />
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>

                <Card>
                    <h2 className={CARD_TITLE_CLASS}>Accuracy by domain</h2>
                    {progress.domainPerformance.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No domain stats yet.</p>
                    ) : (
                        <ul className="mt-3 space-y-2">
                            {progress.domainPerformance.map((domain) => (
                                <li key={domain.domainSlug} className={ROW_CLASS}>
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-medium">{domain.domainTitle}</p>
                                        <p className="text-blue-700 dark:text-blue-300">{domain.accuracyPercent}%</p>
                                    </div>
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        {domain.correctCount}/{domain.answeredCount} correct
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </div>
        </section>
    );
};
