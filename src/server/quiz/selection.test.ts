import { describe, expect, it } from 'vitest';
import { scopeQuestions, selectQuestions } from './selection';
import { catalogOf, seededRandom, topicOf } from './test-support';

const domainsOf = (catalog: ReturnType<typeof catalogOf>) => catalog.domains;

const countsByDomain = (selected: ReturnType<typeof selectQuestions>): number[] =>
    ['development', 'security', 'deployment', 'troubleshooting'].map(
        (slug) => selected.filter((item) => item.domain.slug === slug).length,
    );

describe('scopeQuestions', () => {
    it('gives every question its topic and domain, with the domain sortOrder', () => {
        const scoped = scopeQuestions(catalogOf([1, 1, 0, 0]));

        expect(
            scoped.map((item) => [item.question.key, item.topic.slug, item.domain.slug, item.domain.sortOrder]),
        ).toEqual([
            ['development-0', 'development-topic', 'development', 1],
            ['security-0', 'security-topic', 'security', 2],
        ]);
    });
});

describe('selectQuestions', () => {
    const catalog = catalogOf([10, 10, 10, 10]);
    const candidates = scopeQuestions(catalog);

    it('keeps a topic quiz inside its topic', () => {
        const selected = selectQuestions(
            candidates,
            domainsOf(catalog),
            { mode: 'topic', topicSlug: topicOf('security'), limit: 5 },
            seededRandom(1),
        );

        expect(selected).toHaveLength(5);
        expect(new Set(selected.map((item) => item.topic.slug))).toEqual(new Set([topicOf('security')]));
    });

    it('never repeats a question', () => {
        const selected = selectQuestions(
            candidates,
            domainsOf(catalog),
            { mode: 'exam', topicSlug: undefined, limit: 40 },
            seededRandom(3),
        );

        expect(new Set(selected.map((item) => item.question.key)).size).toBe(40);
    });

    it('picks the same questions for the same seed and different ones for another', () => {
        const pick = (seed: number): string[] =>
            selectQuestions(
                candidates,
                domainsOf(catalog),
                { mode: 'mixed', topicSlug: undefined, limit: 10 },
                seededRandom(seed),
            ).map((item) => item.question.key);

        expect(pick(11)).toEqual(pick(11));
        expect(pick(11)).not.toEqual(pick(12));
    });

    it('draws a mixed quiz from every domain over many draws', () => {
        const random = seededRandom(9);
        const seen = new Set<string>();
        for (let run = 0; run < 20; run += 1) {
            for (const item of selectQuestions(
                candidates,
                domainsOf(catalog),
                { mode: 'mixed', topicSlug: undefined, limit: 10 },
                random,
            )) {
                seen.add(item.domain.slug);
            }
        }

        expect(seen.size).toBe(4);
    });

    it('does not group an exam by domain', () => {
        const selected = selectQuestions(
            candidates,
            domainsOf(catalog),
            { mode: 'exam', topicSlug: undefined, limit: 20 },
            seededRandom(4),
        );
        const domainsInOrder = selected.map((item) => item.domain.slug);
        const changes = domainsInOrder.filter((slug, index) => index > 0 && slug !== domainsInOrder[index - 1]).length;

        expect(countsByDomain(selected)).toEqual([6, 5, 5, 4]);
        expect(changes).toBeGreaterThan(4);
    });

    it('returns nothing for a scope without questions', () => {
        const empty = catalogOf([0, 0, 0, 0]);

        expect(
            selectQuestions(
                scopeQuestions(empty),
                domainsOf(empty),
                { mode: 'exam', topicSlug: undefined, limit: 10 },
                seededRandom(1),
            ),
        ).toEqual([]);
    });
});
