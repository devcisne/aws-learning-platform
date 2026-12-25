import { describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';
import { baseContent, single } from './fixtures';
import type { ContentFiles } from './schemas';

// Two domains listed in the blueprint in the opposite order of their sortOrder, to show the blueprint decides.
const twoDomainContent = (): ContentFiles => {
    const content = baseContent();
    content.blueprint.domains = [
        { slug: 'security', title: 'Security', weightPercent: 26, sortOrder: 2, taskStatements: [] },
        ...content.blueprint.domains,
    ];
    content.structure.domains.unshift({
        slug: 'security',
        description: 'Identity and permissions.',
        topics: [
            {
                slug: 'iam-policy-evaluation',
                title: 'IAM policy evaluation',
                description: 'Explicit deny.',
                lessons: [
                    { slug: 'order', title: 'Order', summary: 'S.', awsDocsUrl: 'https://docs.aws.amazon.com/iam' },
                    {
                        slug: 'boundaries',
                        title: 'Boundaries',
                        summary: 'S.',
                        awsDocsUrl: 'https://docs.aws.amazon.com/iam',
                    },
                ],
            },
        ],
    });
    content.lessonBodies['iam-policy-evaluation/order'] = '# Order\n';
    content.lessonBodies['iam-policy-evaluation/boundaries'] = '# Boundaries\n';
    content.questions = [single(), single({ key: 'iam-question', topicSlug: 'iam-policy-evaluation' })];
    return content;
};

describe('buildCatalog', () => {
    it('describes the exam from the blueprint and the structure', () => {
        expect(buildCatalog(baseContent()).exam).toEqual({
            code: 'dva-c02',
            title: 'AWS Certified Developer - Associate',
            description: 'Study content.',
        });
    });

    it('orders domains by the blueprint and takes title and weight only from it', () => {
        const { domains } = buildCatalog(twoDomainContent());

        expect(domains.map((domain) => [domain.slug, domain.title, domain.weightPercent, domain.sortOrder])).toEqual([
            ['development-with-aws-services', 'Development with AWS Services', 32, 1],
            ['security', 'Security', 26, 2],
        ]);
    });

    it('keeps topics and lessons in file order and attaches each lesson body', () => {
        const security = buildCatalog(twoDomainContent()).domains[1];

        expect(security?.description).toBe('Identity and permissions.');
        expect(security?.topics.map((topic) => topic.slug)).toEqual(['iam-policy-evaluation']);
        expect(security?.topics[0]?.lessons.map((lesson) => [lesson.slug, lesson.body])).toEqual([
            ['order', '# Order\n'],
            ['boundaries', '# Boundaries\n'],
        ]);
    });

    it('lists a blueprint domain without structure with no topics and no description', () => {
        const content = baseContent();
        content.structure.domains = [];

        expect(buildCatalog(content).domains).toEqual([
            expect.objectContaining({ slug: 'development-with-aws-services', description: null, topics: [] }),
        ]);
    });

    it('finds a topic by slug, with its domain', () => {
        const catalog = buildCatalog(twoDomainContent());

        expect(catalog.topicBySlug('iam-policy-evaluation')).toMatchObject({
            slug: 'iam-policy-evaluation',
            domainSlug: 'security',
        });
        expect(catalog.topicBySlug('nope')).toBeUndefined();
    });

    it('finds a question by key and lists them in file order', () => {
        const catalog = buildCatalog(twoDomainContent());

        expect(catalog.questionByKey('iam-question')?.topicSlug).toBe('iam-policy-evaluation');
        expect(catalog.questionByKey('nope')).toBeUndefined();
        expect(catalog.questions.map((question) => question.key)).toEqual([
            'lambda-provisioned-concurrency',
            'iam-question',
        ]);
    });

    it('is not changed by later edits to the content it was built from', () => {
        const content = twoDomainContent();
        const catalog = buildCatalog(content);

        content.questions.pop();
        content.blueprint.domains.forEach((domain) => (domain.title = 'Changed'));

        expect(catalog.questions).toHaveLength(2);
        expect(catalog.domains.map((domain) => domain.title)).toEqual(['Development with AWS Services', 'Security']);
    });

    it('is frozen at every level', () => {
        const catalog = buildCatalog(twoDomainContent());
        const question = catalog.questionByKey('iam-question');

        expect(Object.isFrozen(catalog)).toBe(true);
        expect(Object.isFrozen(catalog.domains)).toBe(true);
        expect(Object.isFrozen(catalog.domains[1]?.topics[0]?.lessons[0])).toBe(true);
        expect(Object.isFrozen(question?.options[0])).toBe(true);
        expect(Object.isFrozen(question?.tags)).toBe(true);
    });

    it('refuses content whose lesson file is missing, which validation would have reported', () => {
        const content = baseContent();
        content.lessonBodies = {};

        expect(() => buildCatalog(content)).toThrow('lambda-fundamentals/lambda-execution-model');
    });
});
