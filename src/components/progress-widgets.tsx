import type { JSX } from 'react';
import { trendOf } from '@/server/progress/trend';
import type { Progress } from '@/server/progress/types';
import { AccuracyBar } from './accuracy-bar';
import { AttemptRow } from './attempt-row';
import { StatCard } from './stat-card';

type ProgressWidgetsProps = {
    progress: Progress;
};

const FIGURE_CLASS = 'text-3xl font-medium tabular-nums';
const SECTION_TITLE_CLASS = 'text-2xl font-medium';

// Built for the 700 px column of the page: two figures per row on a phone, four from the small breakpoint up, and the
// two lists one under the other.
export const ProgressWidgets = ({ progress }: ProgressWidgetsProps): JSX.Element => {
    const { label: trendLabel, latestAverage, previousAverage } = trendOf(progress.recentAttempts);

    return (
        <div className="space-y-12">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
                <StatCard label="Completed attempts">
                    <span className={FIGURE_CLASS}>{progress.summary.attemptsCompleted}</span>
                </StatCard>
                <StatCard label="Questions answered">
                    <span className={FIGURE_CLASS}>{progress.summary.questionsAnswered}</span>
                </StatCard>
                <StatCard label="Correct answers">
                    <span className={FIGURE_CLASS}>{progress.summary.correctAnswers}</span>
                </StatCard>
                <StatCard label="Accuracy">
                    <span className={FIGURE_CLASS}>{progress.summary.accuracyPercent}%</span>
                </StatCard>
                <StatCard label="Trend (recent window)" className="col-span-2 sm:col-span-4">
                    <span className="font-medium">{trendLabel}</span>
                    {latestAverage !== null ? (
                        <span className="mt-1 block text-sm text-muted">
                            Latest avg: {latestAverage}%
                            {previousAverage !== null ? ` · Previous avg: ${previousAverage}%` : ''}
                        </span>
                    ) : null}
                </StatCard>
            </dl>

            <section>
                <h2 className={SECTION_TITLE_CLASS}>Recent attempts</h2>
                {progress.recentAttempts.length === 0 ? (
                    <p className="mt-3 text-muted">No completed attempts yet.</p>
                ) : (
                    <ul className="mt-4">
                        {progress.recentAttempts.map((attempt) => (
                            <AttemptRow key={attempt.attemptId} attempt={attempt} />
                        ))}
                    </ul>
                )}
            </section>

            <section>
                <h2 className={SECTION_TITLE_CLASS}>Accuracy by domain</h2>
                {progress.domainPerformance.length === 0 ? (
                    <p className="mt-3 text-muted">No domain stats yet.</p>
                ) : (
                    <ul className="mt-4">
                        {progress.domainPerformance.map((domain) => (
                            <li key={domain.domainSlug} className="border-t border-line py-4">
                                <div className="flex items-baseline justify-between gap-4">
                                    <p className="font-medium">{domain.domainTitle}</p>
                                    <p className="tabular-nums">{domain.accuracyPercent}%</p>
                                </div>
                                <p className="mb-2 text-sm text-muted">
                                    {domain.correctCount}/{domain.answeredCount} correct
                                </p>
                                <AccuracyBar percent={domain.accuracyPercent} />
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
};
