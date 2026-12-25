import type { Catalog } from '../content/catalog';
import { finalizeOverdueExams } from '../quiz/finalize-overdue-exams';
import { studyTopicPath, topicQuizPath } from '../paths';
import { loadAnswers, type AnswerRow } from './attempt-queries';
import { parseFilters, recommendationOptionsSchema, requireValid, type RecommendationOptions } from './filters';
import { scoreTopic } from './recommendation-scoring';
import { tallyBy } from './tally';
import type { ProgressDeps, Recommendation, Recommendations } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

const byPriority = (left: Recommendation, right: Recommendation): number =>
    right.priorityScore - left.priorityScore ||
    right.stats.answeredCount - left.stats.answeredCount ||
    // Pinned to a language so the order does not depend on the server's locale.
    left.topicTitle.localeCompare(right.topicTitle, 'en');

const buildRecommendations = (
    catalog: Catalog,
    answers: readonly AnswerRow[],
    options: RecommendationOptions,
    now: number,
): Recommendations => {
    const tallies = tallyBy(answers, ({ topicSlug }) => topicSlug);
    // Walking the catalog, not the answers, is what leaves out a topic that no longer exists. It also makes the order
    // of equal recommendations the catalog's, whatever order the database returned rows in.
    const considered = catalog.domains.flatMap((domain) =>
        domain.topics.flatMap((topic) => {
            const tally = tallies.get(topic.slug);
            return tally ? [{ domain, topic, tally }] : [];
        }),
    );

    const recommendations = considered
        .filter(({ tally }) => tally.answeredCount >= options.minAnswered)
        .map(({ domain, topic, tally }): Recommendation => {
            // A clock that moved back must not make an answer come from the future.
            const daysSinceLastAttempt = Math.max(0, Math.floor((now - tally.lastAnsweredAt) / DAY_MS));
            const { accuracyPercent, priorityScore, confidence } = scoreTopic({ ...tally, daysSinceLastAttempt });
            return {
                topicSlug: topic.slug,
                topicTitle: topic.title,
                domainSlug: domain.slug,
                domainTitle: domain.title,
                priorityScore,
                confidence,
                rationale: `${accuracyPercent}% accuracy over ${tally.answeredCount} questions; last attempted ${daysSinceLastAttempt} days ago.`,
                stats: {
                    answeredCount: tally.answeredCount,
                    correctCount: tally.correctCount,
                    accuracyPercent,
                    lastAnsweredAt: tally.lastAnsweredAt,
                    daysSinceLastAttempt,
                },
                actions: { reviewTopicHref: studyTopicPath(topic.slug), retryQuizHref: topicQuizPath(topic.slug) },
            };
        })
        .toSorted(byPriority)
        .slice(0, options.limit);

    return {
        generatedAt: now,
        summary: {
            consideredTopics: considered.length,
            returnedTopics: recommendations.length,
            filtering: { mode: options.mode, minAnswered: options.minAnswered, limit: options.limit },
        },
        recommendations,
    };
};

// The topics the user should study next, from the answers in their completed attempts. An exam they abandoned past
// its deadline is completed first, so it counts. Fewer topics than asked for, even none, is a normal result.
export const getRecommendations = async (
    deps: ProgressDeps,
    userId: string,
    input: unknown = {},
): Promise<Recommendations> => {
    const options = requireValid(parseFilters(recommendationOptionsSchema, input));
    await finalizeOverdueExams(deps, userId);
    // A single statement is a consistent read on its own.
    const answers = loadAnswers(deps.db, userId, { mode: options.mode });
    return buildRecommendations(deps.catalog, answers, options, deps.now());
};
