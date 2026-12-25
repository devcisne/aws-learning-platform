import { describe, expect, it } from 'vitest';
import { shuffle } from './shuffle';
import { seededRandom } from './test-support';

describe('shuffle', () => {
    it('returns the same items in some order, and leaves its input alone', () => {
        const items = [1, 2, 3, 4, 5, 6, 7];

        const shuffled = shuffle(items, seededRandom(1));

        expect(shuffled.toSorted()).toEqual(items);
        expect(items).toEqual([1, 2, 3, 4, 5, 6, 7]);
    });

    it('handles no items and one item', () => {
        expect(shuffle([], seededRandom(1))).toEqual([]);
        expect(shuffle(['only'], seededRandom(1))).toEqual(['only']);
    });

    it('gives the same order for the same seed', () => {
        const items = Array.from({ length: 20 }, (_, index) => index);

        expect(shuffle(items, seededRandom(42))).toEqual(shuffle(items, seededRandom(42)));
        expect(shuffle(items, seededRandom(42))).not.toEqual(shuffle(items, seededRandom(43)));
    });

    it('makes every ordering of three items about equally likely', () => {
        // The seed is fixed, so the counts are the same on every run. Sorting by a random key, a common mistake,
        // would not pass this tolerance.
        const random = seededRandom(2024);
        const counts = new Map<string, number>();
        const runs = 6000;
        for (let run = 0; run < runs; run += 1) {
            const ordering = shuffle(['a', 'b', 'c'], random).join('');
            counts.set(ordering, (counts.get(ordering) ?? 0) + 1);
        }

        expect(counts.size).toBe(6);
        for (const count of counts.values()) {
            expect(count).toBeGreaterThan(runs / 6 - 100);
            expect(count).toBeLessThan(runs / 6 + 100);
        }
    });

    it('can put any item in any place', () => {
        const random = seededRandom(5);
        const firstPlace = new Set<number>();
        for (let run = 0; run < 200; run += 1) firstPlace.add(shuffle([0, 1, 2, 3, 4], random)[0] as number);

        expect(firstPlace.size).toBe(5);
    });
});
