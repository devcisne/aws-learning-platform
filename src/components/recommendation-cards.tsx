import Link from 'next/link';
import type { JSX } from 'react';
import { QUIZ_START_PATH } from '@/lib/paths';
import type { Recommendations } from '@/server/progress/types';
import { Card } from './card';
import { LocalTime } from './local-time';

type RecommendationCardsProps = {
    data: Recommendations;
};

export const RecommendationCards = ({ data }: RecommendationCardsProps): JSX.Element => {
    const isEmpty = data.recommendations.length === 0;

    return (
        <Card>
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
                    Study next recommendations
                </h2>
                {isEmpty ? null : (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                        Generated <LocalTime at={data.generatedAt} />
                    </p>
                )}
            </div>

            {isEmpty ? (
                <>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                        Complete a few quiz attempts to unlock personalized recommendations.
                    </p>
                    <Link
                        href={QUIZ_START_PATH}
                        className="mt-3 inline-flex rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
                    >
                        Start a quiz →
                    </Link>
                </>
            ) : (
                <ul className="mt-3 space-y-2">
                    {data.recommendations.map((recommendation) => (
                        <li
                            key={recommendation.topicSlug}
                            className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-3 text-sm dark:border-slate-700/70 dark:bg-slate-800/60"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="font-medium">{recommendation.topicTitle}</p>
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        {recommendation.domainTitle}
                                    </p>
                                </div>
                                <div className="text-right">
                                    <p className="text-blue-700 dark:text-blue-300">
                                        Priority {recommendation.priorityScore}
                                    </p>
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        {recommendation.confidence} confidence
                                    </p>
                                </div>
                            </div>

                            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                                {recommendation.rationale}
                            </p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                                Accuracy {recommendation.stats.accuracyPercent}% · {recommendation.stats.correctCount}/
                                {recommendation.stats.answeredCount} correct
                            </p>

                            <div className="mt-3 flex flex-wrap gap-2">
                                <Link
                                    href={recommendation.actions.reviewTopicHref}
                                    className="inline-flex rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700"
                                >
                                    Review topic
                                </Link>
                                <Link
                                    href={recommendation.actions.retryQuizHref}
                                    className="inline-flex rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                                >
                                    Retry quiz
                                </Link>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
};
