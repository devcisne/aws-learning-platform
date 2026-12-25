import { toPercent } from '../percent';
import { finalizeOverdueExams } from '../quiz/expiry';
import { loadAnswers } from './attempt-queries';
import { tallyBy } from './tally';
import type { ProgressDeps } from './types';

// Whole percent correct per topic slug, over answered questions of completed attempts of any mode (design §5).
// Walking the catalog, not the answers, leaves out topics that were removed.
export const topicAccuracies = async (deps: ProgressDeps, userId: string): Promise<ReadonlyMap<string, number>> => {
    await finalizeOverdueExams(deps, userId);
    const tallies = tallyBy(loadAnswers(deps.db, userId, {}), ({ topicSlug }) => topicSlug);
    return new Map(
        deps.catalog.domains
            .flatMap((domain) => domain.topics)
            .flatMap(({ slug }): [string, number][] => {
                const tally = tallies.get(slug);
                return tally ? [[slug, toPercent(tally.correctCount, tally.answeredCount)]] : [];
            }),
    );
};
