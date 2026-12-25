import { describe, expect, it } from 'vitest';
import { confidenceOf, scoreTopic } from './recommendation-scoring';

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

    it('weighs 80% weakness and 20% staleness, then rounds', () => {
        // 0.8 * 100 + 0.2 * 0
        expect(score(3, 0, 0).priorityScore).toBe(80);
        // 0.8 * 0 + 0.2 * 100
        expect(score(3, 3, 30).priorityScore).toBe(20);
        // 42% over 19 questions, last attempted 6 days ago: 0.8 * 58 + 0.2 * 20 = 50.4
        expect(score(19, 8, 6).priorityScore).toBe(50);
    });

    it('uses the accuracy already rounded to a percent for the weakness', () => {
        // 1 of 3 is 33.3%, so 33% and a weakness of 67: 53.6. With 66.7 it would be 53.36 and round to 53.
        expect(score(3, 1, 0).priorityScore).toBe(54);
        // 2 of 3 is 66.7%, so 67% and a weakness of 33: 26.4
        expect(score(3, 2, 0).priorityScore).toBe(26);
    });

    it('ranks the weaker of two topics with the same staleness higher', () => {
        expect(score(10, 3, 2).priorityScore).toBeGreaterThan(score(10, 8, 2).priorityScore);
    });

    it('ranks the staler of two equally weak topics higher', () => {
        expect(score(10, 5, 30).priorityScore).toBeGreaterThan(score(10, 5, 1).priorityScore);
    });

    // 0.8 * 50 weakness plus 0.2 of a staleness that grows evenly to 100 at 30 days and stops there.
    it.each([
        ['today', 0, 40],
        ['yesterday', 1, 41],
        ['15 days ago', 15, 50],
        ['30 days ago', 30, 60],
        ['60 days ago', 60, 60],
    ])('scores a topic at 50%% correct practiced %s', (_when, days, priority) => {
        expect(score(10, 5, days).priorityScore).toBe(priority);
    });

    it('reproduces the other two examples of the proposal', () => {
        expect(score(10, 7, 0).priorityScore).toBe(24);
        expect(score(10, 9, 30).priorityScore).toBe(28);
    });

    it('does not change with the number of answers', () => {
        expect(score(5, 4, 12).priorityScore).toBe(score(50, 40, 12).priorityScore);
        expect(score(1, 1, 0).priorityScore).toBe(score(100, 100, 0).priorityScore);
    });

    it('stays within 0 to 100', () => {
        const scores = [score(1, 0, 0), score(1, 1, 400), score(500, 0, 400), score(500, 500, 0)].map(
            ({ priorityScore }) => priorityScore,
        );

        expect(scores.every((priority) => priority >= 0 && priority <= 100)).toBe(true);
    });

    it('includes the confidence', () => {
        expect(score(3, 1, 0).confidence).toBe('low');
        expect(score(25, 5, 0).confidence).toBe('high');
    });
});
