import { describe, expect, it } from 'vitest';
import { scopeQuestions } from './selection';
import { buildSnapshot } from './snapshot';
import { catalogOf, seededRandom } from './test-support';

const [scoped] = scopeQuestions(catalogOf([4, 0, 0, 0]));
if (!scoped) throw new Error('The fixture catalog is missing its questions.');

describe('buildSnapshot', () => {
    it('copies the whole question with its topic and domain', () => {
        const snapshot = buildSnapshot(scoped, seededRandom(1));

        expect(snapshot).toEqual({
            key: 'development-0',
            prompt: 'Prompt of development-0',
            questionType: 'single',
            difficulty: 'medium',
            tags: ['lambda'],
            explanation: 'Explanation of development-0',
            options: expect.arrayContaining([
                { id: 'a', content: 'development-0 option a', isCorrect: true },
                { id: 'b', content: 'development-0 option b', isCorrect: false },
            ]) as unknown,
            topic: { slug: 'development-topic', title: 'Development topic' },
            domain: { slug: 'development', title: 'Development', sortOrder: 1 },
        });
        expect(snapshot.options).toHaveLength(4);
    });

    it('shares nothing with the catalog', () => {
        const snapshot = buildSnapshot(scoped, seededRandom(1));

        expect(snapshot.tags).not.toBe(scoped.question.tags);
        expect(snapshot.options[0]).not.toBe(scoped.question.options[0]);
        expect(snapshot.topic).not.toBe(scoped.topic);
        expect(snapshot.domain).not.toBe(scoped.domain);
    });

    it('puts the options in a shuffled order that depends only on the random source', () => {
        const order = (seed: number): string[] => buildSnapshot(scoped, seededRandom(seed)).options.map((o) => o.id);

        expect(order(3)).toEqual(order(3));
        const orders = new Set(Array.from({ length: 30 }, (_, seed) => order(seed).join('')));
        expect(orders.size).toBeGreaterThan(10);
    });

    it('does not always put the correct option in the same place', () => {
        const random = seededRandom(8);
        const positions = new Set(
            Array.from({ length: 50 }, () => buildSnapshot(scoped, random).options.findIndex((o) => o.isCorrect)),
        );

        expect(positions).toEqual(new Set([0, 1, 2, 3]));
    });
});
