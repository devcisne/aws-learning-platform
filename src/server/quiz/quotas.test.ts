import { describe, expect, it } from 'vitest';
import { allocateDomainQuotas } from './quotas';

const dvaDomains = [
    { slug: 'development', weightPercent: 32, sortOrder: 0 },
    { slug: 'security', weightPercent: 26, sortOrder: 1 },
    { slug: 'deployment', weightPercent: 24, sortOrder: 2 },
    { slug: 'troubleshooting', weightPercent: 18, sortOrder: 3 },
];

const total = (quotas: Map<string, number>): number => [...quotas.values()].reduce((sum, value) => sum + value, 0);

describe('allocateDomainQuotas', () => {
    it('splits by weight using largest remainders', () => {
        const quotas = allocateDomainQuotas(dvaDomains, 10);

        expect(Object.fromEntries(quotas)).toEqual({
            development: 3,
            security: 3,
            deployment: 2,
            troubleshooting: 2,
        });
    });

    it('matches the real exam split for 65 questions', () => {
        const quotas = allocateDomainQuotas(dvaDomains, 65);

        expect(Object.fromEntries(quotas)).toEqual({
            development: 21,
            security: 17,
            deployment: 15,
            troubleshooting: 12,
        });
    });

    it('gives domains without a weight no reserved share', () => {
        const quotas = allocateDomainQuotas(
            [...dvaDomains, { slug: 'unweighted', weightPercent: 0, sortOrder: 4 }],
            10,
        );

        expect(quotas.get('unweighted')).toBe(0);
        expect(total(quotas)).toBe(10);
    });

    it('breaks equal remainders by sortOrder', () => {
        const quotas = allocateDomainQuotas(
            [
                { slug: 'second', weightPercent: 50, sortOrder: 1 },
                { slug: 'first', weightPercent: 50, sortOrder: 0 },
            ],
            3,
        );

        expect(Object.fromEntries(quotas)).toEqual({ first: 2, second: 1 });
    });

    // 10 × 1/6, 10 × 1/6 and 10 × 4/6 all leave a remainder of exactly 4/6, but in floating point the share 6.666…
    // and the share 1.666… have different fractional parts, which would let the heaviest domain win the tie.
    it('breaks ties that floating point would not see as ties, by sortOrder', () => {
        const quotas = allocateDomainQuotas(
            [
                { slug: 'a', weightPercent: 1, sortOrder: 0 },
                { slug: 'b', weightPercent: 1, sortOrder: 1 },
                { slug: 'c', weightPercent: 4, sortOrder: 2 },
            ],
            10,
        );

        expect(Object.fromEntries(quotas)).toEqual({ a: 2, b: 2, c: 6 });
    });

    it('always sums to the requested count', () => {
        for (let count = 0; count <= 65; count += 1) {
            expect(total(allocateDomainQuotas(dvaDomains, count))).toBe(count);
        }
    });

    it('returns all zeros when no domain is weighted', () => {
        const quotas = allocateDomainQuotas([{ slug: 'a', weightPercent: 0, sortOrder: 0 }], 5);

        expect(quotas.get('a')).toBe(0);
    });
});
