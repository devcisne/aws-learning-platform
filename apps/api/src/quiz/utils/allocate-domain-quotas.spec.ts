import { describe, expect, it } from 'vitest';
import { allocateDomainQuotas } from './allocate-domain-quotas';

const dvaDomains = [
    { id: 'development', weightPercent: 32, sortOrder: 0 },
    { id: 'security', weightPercent: 26, sortOrder: 1 },
    { id: 'deployment', weightPercent: 24, sortOrder: 2 },
    { id: 'troubleshooting', weightPercent: 18, sortOrder: 3 },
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
            [...dvaDomains, { id: 'unweighted', weightPercent: null, sortOrder: 4 }],
            10,
        );

        expect(quotas.get('unweighted')).toBe(0);
        expect(total(quotas)).toBe(10);
    });

    it('breaks equal remainders by sortOrder', () => {
        const quotas = allocateDomainQuotas(
            [
                { id: 'second', weightPercent: 50, sortOrder: 1 },
                { id: 'first', weightPercent: 50, sortOrder: 0 },
            ],
            3,
        );

        expect(Object.fromEntries(quotas)).toEqual({ first: 2, second: 1 });
    });

    it('always sums to the requested count', () => {
        for (let count = 0; count <= 65; count += 1) {
            expect(total(allocateDomainQuotas(dvaDomains, count))).toBe(count);
        }
    });

    it('returns all zeros when no domain is weighted', () => {
        const quotas = allocateDomainQuotas([{ id: 'a', weightPercent: null, sortOrder: 0 }], 5);

        expect(quotas.get('a')).toBe(0);
    });
});
