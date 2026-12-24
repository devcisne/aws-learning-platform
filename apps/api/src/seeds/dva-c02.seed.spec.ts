import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DomainEntity, TopicEntity } from '../entities';
import { Blueprint } from '../question-bank/types';
import { createTestDataSource } from '../test-utils/create-test-data-source';
import { seedDvaC02Structure } from './dva-c02.seed';

const buildBlueprint = (developmentWeight = 32): Blueprint => ({
    examCode: 'dva-c02',
    guide: { url: 'https://example.com/guide.pdf', version: '1.3', sha256: 'abc', fetchedAt: '2026-11-12T00:00:00.000Z' },
    domains: [
        { slug: 'development-with-aws-services', title: 'Development with AWS Services', weightPercent: developmentWeight, sortOrder: 1, taskStatements: [] },
        { slug: 'security', title: 'Security', weightPercent: 26, sortOrder: 2, taskStatements: [] },
        { slug: 'deployment', title: 'Deployment', weightPercent: 24, sortOrder: 3, taskStatements: [] },
        { slug: 'troubleshooting-and-optimization', title: 'Troubleshooting and Optimization', weightPercent: 18, sortOrder: 4, taskStatements: [] },
    ],
});

describe('seedDvaC02Structure', () => {
    let dataSource: DataSource;

    beforeEach(async () => {
        dataSource = await createTestDataSource();
    });

    afterEach(async () => {
        await dataSource.destroy();
    });

    it('creates every blueprint domain with its weight and order', async () => {
        await seedDvaC02Structure(dataSource, buildBlueprint());

        const domains = await dataSource.getRepository(DomainEntity).find({ order: { sortOrder: 'ASC' } });
        expect(domains.map((domain) => [domain.slug, domain.title, domain.weightPercent, domain.sortOrder])).toEqual([
            ['development-with-aws-services', 'Development with AWS Services', 32, 1],
            ['security', 'Security', 26, 2],
            ['deployment', 'Deployment', 24, 3],
            ['troubleshooting-and-optimization', 'Troubleshooting and Optimization', 18, 4],
        ]);
        expect(await dataSource.getRepository(TopicEntity).count()).toBeGreaterThan(0);
    });

    it('updates a changed weight in place', async () => {
        await seedDvaC02Structure(dataSource, buildBlueprint(32));
        const before = await dataSource.getRepository(DomainEntity).findOneByOrFail({ slug: 'development-with-aws-services' });

        await seedDvaC02Structure(dataSource, buildBlueprint(30));

        const after = await dataSource.getRepository(DomainEntity).findOneByOrFail({ slug: 'development-with-aws-services' });
        expect(after.id).toBe(before.id);
        expect(after.weightPercent).toBe(30);
        expect(await dataSource.getRepository(DomainEntity).count()).toBe(4);
    });

    it('refuses topics for a domain the blueprint does not define', async () => {
        const blueprint = buildBlueprint();
        blueprint.domains = blueprint.domains.filter((domain) => domain.slug !== 'security');

        await expect(seedDvaC02Structure(dataSource, blueprint)).rejects.toThrow(/security/);
    });
});
