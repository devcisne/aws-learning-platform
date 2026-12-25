import type { Catalog } from '../content/catalog';
import { toPercent } from '../percent';
import { inTransaction } from '../quiz/attempt-store';
import { finalizeOverdueExams } from '../quiz/finalize-overdue-exams';
import {
    loadAnswers,
    loadCompletedAttempts,
    loadSnapshotDomainTitles,
    type AnswerRow,
    type CompletedAttempt,
} from './attempt-queries';
import { parseFilters, progressFiltersSchema, requireValid } from './filters';
import { tallyBy } from './tally';
import type { DomainPerformance, Progress, ProgressDeps, RecentAttempt } from './types';

type ProgressInput = {
    attempts: readonly CompletedAttempt[];
    answers: readonly AnswerRow[];
    catalog: Catalog;
    // Titles of domains that left the catalog, from the snapshots.
    removedDomainTitles: ReadonlyMap<string, string>;
    recentLimit: number;
};

const byNewestFinish = (left: CompletedAttempt, right: CompletedAttempt): number =>
    right.finishedAt - left.finishedAt || left.id.localeCompare(right.id);

const toRecentAttempts = (
    attempts: readonly CompletedAttempt[],
    answers: readonly AnswerRow[],
    recentLimit: number,
): RecentAttempt[] => {
    const tallies = tallyBy(answers, ({ attemptId }) => attemptId);
    return attempts
        .toSorted(byNewestFinish)
        .slice(0, recentLimit)
        .map((attempt) => {
            const correctCount = tallies.get(attempt.id)?.correctCount ?? 0;
            return {
                attemptId: attempt.id,
                mode: attempt.mode,
                totalQuestions: attempt.totalQuestions,
                correctCount,
                scorePercent: toPercent(correctCount, attempt.totalQuestions),
                finishedAt: attempt.finishedAt,
            };
        });
};

// The catalog's domains in blueprint order, then the ones it no longer has by title.
const toDomainPerformance = (
    answers: readonly AnswerRow[],
    catalog: Catalog,
    removedDomainTitles: ReadonlyMap<string, string>,
): DomainPerformance[] => {
    const tallies = tallyBy(answers, ({ domainSlug }) => domainSlug);
    const performance = (domainSlug: string, domainTitle: string): DomainPerformance[] => {
        const tally = tallies.get(domainSlug);
        return tally
            ? [
                  {
                      domainSlug,
                      domainTitle,
                      answeredCount: tally.answeredCount,
                      correctCount: tally.correctCount,
                      accuracyPercent: toPercent(tally.correctCount, tally.answeredCount),
                  },
              ]
            : [];
    };
    const removed = [...removedDomainTitles].flatMap(([slug, title]) => performance(slug, title));
    return [
        ...catalog.domains.flatMap((domain) => performance(domain.slug, domain.title)),
        ...removed.toSorted((left, right) => left.domainTitle.localeCompare(right.domainTitle)),
    ];
};

const buildProgress = ({ attempts, answers, catalog, removedDomainTitles, recentLimit }: ProgressInput): Progress => {
    const correctAnswers = answers.filter((answer) => answer.isCorrect).length;
    return {
        summary: {
            attemptsCompleted: attempts.length,
            questionsAnswered: answers.length,
            correctAnswers,
            accuracyPercent: toPercent(correctAnswers, answers.length),
        },
        recentAttempts: toRecentAttempts(attempts, answers, recentLimit),
        domainPerformance: toDomainPerformance(answers, catalog, removedDomainTitles),
    };
};

// What the user has done in their completed attempts, optionally narrowed by mode and the days they finished on. An
// exam they abandoned past its deadline is completed first, so it counts. An invalid filter is an error that names
// it, never a result for the rest. Titles come from the catalog, so a domain that was renamed shows its current name;
// one that was removed keeps the title its attempts were taken under.
export const getProgress = async (deps: ProgressDeps, userId: string, input: unknown = {}): Promise<Progress> => {
    const filters = requireValid(parseFilters(progressFiltersSchema, input));
    await finalizeOverdueExams(deps, userId);

    // One consistent view, in a fixed number of reads. Only rows of the user's own attempts are ever selected.
    const { attempts, answers, removedDomainTitles } = await inTransaction(
        deps.db,
        (tx) => {
            const attempts = loadCompletedAttempts(tx, userId, filters);
            const answers = loadAnswers(tx, userId, filters);
            const knownDomains = new Set(deps.catalog.domains.map((domain) => domain.slug));
            const removedDomains = [...new Set(answers.map((answer) => answer.domainSlug))].filter(
                (slug) => !knownDomains.has(slug),
            );
            return {
                attempts,
                answers,
                removedDomainTitles:
                    removedDomains.length === 0
                        ? new Map<string, string>()
                        : loadSnapshotDomainTitles(tx, userId, filters, removedDomains),
            };
        },
        'deferred',
    );

    return buildProgress({
        attempts,
        answers,
        catalog: deps.catalog,
        removedDomainTitles,
        recentLimit: filters.recentLimit,
    });
};
