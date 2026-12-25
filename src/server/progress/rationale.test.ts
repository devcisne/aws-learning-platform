import { describe, expect, it } from 'vitest';
import { rationaleOf } from './rationale';

describe('rationaleOf', () => {
    it.each([
        [0, '25% accuracy over 4 questions; last attempted today.'],
        [1, '25% accuracy over 4 questions; last attempted 1 day ago.'],
        [2, '25% accuracy over 4 questions; last attempted 2 days ago.'],
    ])('says %i days since the last attempt in words', (days, text) => {
        expect(rationaleOf(25, 4, days)).toBe(text);
    });

    it('says "1 question", not "1 questions"', () => {
        expect(rationaleOf(100, 1, 2)).toBe('100% accuracy over 1 question; last attempted 2 days ago.');
    });
});
