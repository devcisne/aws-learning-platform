export type WeightedDomain = {
    id: string;
    weightPercent: number | null;
    sortOrder: number;
};

// Largest-remainder apportionment of `count` questions across domains by weight.
// Leftover slots go to the largest fractional parts; ties go to the lower sortOrder.
// Domains without a weight get 0, so the result sums to 0 when nothing is weighted.
export const allocateDomainQuotas = (domains: WeightedDomain[], count: number): Map<string, number> => {
    const weighted = domains.filter((domain) => (domain.weightPercent ?? 0) > 0);
    const totalWeight = weighted.reduce((sum, domain) => sum + (domain.weightPercent ?? 0), 0);
    const quotas = new Map(domains.map((domain) => [domain.id, 0]));

    if (totalWeight === 0 || count <= 0) {
        return quotas;
    }

    const shares = weighted.map((domain) => {
        const exact = (count * (domain.weightPercent ?? 0)) / totalWeight;
        return { domain, floor: Math.floor(exact), remainder: exact - Math.floor(exact) };
    });

    for (const share of shares) {
        quotas.set(share.domain.id, share.floor);
    }

    const leftover = count - shares.reduce((sum, share) => sum + share.floor, 0);
    const byRemainder = [...shares].sort(
        (left, right) => right.remainder - left.remainder || left.domain.sortOrder - right.domain.sortOrder,
    );

    for (const share of byRemainder.slice(0, leftover)) {
        quotas.set(share.domain.id, share.floor + 1);
    }

    return quotas;
};
