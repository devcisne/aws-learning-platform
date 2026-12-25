import { describe, expect, it } from 'vitest';
import { confidenceOf, recencyScoreOf, scoreTopic } from './recommendation-scoring';

describe('recencyScoreOf', () => {
    it.each([
        [0, 20],
        [3, 20],
        [4, 14],
        [7, 14],
        [8, 8],
        [14, 8],
        [15, 4],
        [400, 4],
    ])('after %i days is %i', (days, score) => {
        expect(recencyScoreOf(days)).toBe(score);
    });
});

describe('confidenceOf', () => {
    it.each([
        [1, 'low'],
        [7, 'low'],
        [8, 'medium'],
        [19, 'medium'],
        [20, 'high'],
        [200, 'high'],
    ] as const)('over %i answers is %s', (answeredCount, confidence) => {
        expect(confidenceOf(answeredCount)).toBe(confidence);
    });
});

describe('scoreTopic', () => {
    const score = (answeredCount: number, correctCount: number, daysSinceLastAttempt: number) =>
        scoreTopic({ answeredCount, correctCount, daysSinceLastAttempt });

    it('rounds the accuracy to a whole percent', () => {
        expect(score(3, 1, 0).accuracyPercent).toBe(33);
        expect(score(3, 2, 0).accuracyPercent).toBe(67);
        expect(score(19, 8, 6).accuracyPercent).toBe(42);
    });

    it('weighs 60% weakness, 25% volume and 15% recency, then rounds', () => {
        // 0.6 * 100 + 0.25 * 20 + 0.15 * 20
        expect(score(3, 0, 0).priorityScore).toBe(68);
        // 0.6 * 0 + 0.25 * 20 + 0.15 * 20
        expect(score(3, 3, 0).priorityScore).toBe(8);
        // The spec's example, 42% over 19 questions, last attempted 6 days ago: 34.8 + 5 + 2.1 = 41.9
        expect(score(19, 8, 6).priorityScore).toBe(42);
    });

    it('uses the accuracy already rounded to a percent for the weakness', () => {
        // 1 of 3 is 33.3%, so 33% and a weakness of 67: 40.2 + 5 + 3 = 48.2. With 66.7 it would be 48.
        expect(score(3, 1, 0).priorityScore).toBe(48);
        // 2 of 3 is 66.7%, so 67% and a weakness of 33: 19.8 + 5 + 3 = 27.8
        expect(score(3, 2, 0).priorityScore).toBe(28);
    });

    it('ranks the weaker of two topics with the same volume and recency higher', () => {
        expect(score(10, 3, 2).priorityScore).toBeGreaterThan(score(10, 8, 2).priorityScore);
    });

    it('ranks the more recently practised of two equally weak topics higher', () => {
        expect(score(10, 3, 2).priorityScore).toBeGreaterThan(score(10, 3, 30).priorityScore);
    });

    // log2(answered + 1) * 20 is already 20 at one answer, and 20 is the cap, so as the formula is written the volume
    // term is the same 5 points for every topic that has been answered at all.
    it('gives every answered topic the full volume term, as the formula is written', () => {
        expect(score(1, 1, 0).priorityScore).toBe(score(100, 100, 0).priorityScore);
    });

    it('stays within 0 to 100', () => {
        const scores = [score(1, 0, 0), score(1, 1, 400), score(500, 0, 0), score(500, 500, 0)].map(
            ({ priorityScore }) => priorityScore,
        );

        expect(scores.every((priority) => priority >= 0 && priority <= 100)).toBe(true);
    });

    it('includes the confidence', () => {
        expect(score(3, 1, 0).confidence).toBe('low');
        expect(score(25, 5, 0).confidence).toBe('high');
    });
});
