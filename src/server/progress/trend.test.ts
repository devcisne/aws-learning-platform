import { describe, expect, it } from 'vitest';
import { trendOf } from './trend';

// Newest first, as the recent attempts are.
const scores = (...scorePercents: number[]): { scorePercent: number }[] =>
    scorePercents.map((scorePercent) => ({ scorePercent }));

describe('trendOf', () => {
    it('has nothing to say without attempts', () => {
        expect(trendOf([])).toEqual({
            label: 'Not enough attempts to calculate trend yet.',
            latestAverage: null,
            previousAverage: null,
        });
    });

    it('shows the average of the latest three, but no trend, until there is something to compare with', () => {
        expect(trendOf(scores(50, 100, 0))).toEqual({
            label: 'Not enough attempts to calculate trend yet.',
            latestAverage: 50,
            previousAverage: null,
        });
    });

    it('compares the latest three with the three before', () => {
        expect(trendOf(scores(80, 70, 60, 50, 40, 30))).toEqual({
            label: 'Up 30% vs previous window',
            latestAverage: 70,
            previousAverage: 40,
        });
        expect(trendOf(scores(30, 40, 50, 60, 70, 80))).toMatchObject({ label: 'Down 30% vs previous window' });
    });

    it('is stable when the rounded averages are equal', () => {
        expect(trendOf(scores(60, 60, 60, 60, 60, 60))).toMatchObject({ label: 'Stable vs previous window' });
    });

    it('compares with whatever is left of the previous window, and ignores attempts beyond the sixth', () => {
        expect(trendOf(scores(90, 90, 90, 60))).toMatchObject({ latestAverage: 90, previousAverage: 60 });
        expect(trendOf(scores(10, 10, 10, 10, 10, 10, 100, 100))).toMatchObject({ label: 'Stable vs previous window' });
    });

    it('rounds the averages to a whole percent', () => {
        expect(trendOf(scores(100, 100, 99, 0, 0, 1))).toMatchObject({ latestAverage: 100, previousAverage: 0 });
    });
});
