import type { RecentAttempt } from './types';

export type Trend = {
    label: string;
    latestAverage: number | null;
    previousAverage: number | null;
};

const WINDOW = 3;

const averageScore = (attempts: readonly Pick<RecentAttempt, 'scorePercent'>[]): number | null =>
    attempts.length === 0
        ? null
        : Math.round(attempts.reduce((total, attempt) => total + attempt.scorePercent, 0) / attempts.length);

// The average score of the latest three attempts against the three before them. Attempts are newest first, and
// only the ones given count, so the trend depends on how many recent attempts the page asks for.
export const trendOf = (recentAttempts: readonly Pick<RecentAttempt, 'scorePercent'>[]): Trend => {
    const latestAverage = averageScore(recentAttempts.slice(0, WINDOW));
    const previousAverage = averageScore(recentAttempts.slice(WINDOW, 2 * WINDOW));
    if (latestAverage === null || previousAverage === null) {
        return { label: 'Not enough attempts to calculate trend yet.', latestAverage, previousAverage };
    }

    const delta = latestAverage - previousAverage;
    const label =
        delta > 0
            ? `Up ${delta}% vs previous window`
            : delta < 0
              ? `Down ${Math.abs(delta)}% vs previous window`
              : 'Stable vs previous window';
    return { label, latestAverage, previousAverage };
};
