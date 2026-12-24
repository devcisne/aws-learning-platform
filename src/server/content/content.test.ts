import { describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';
import { checkContent, readContentFiles } from './load-content';

// Guards the committed content: any question or lesson that breaks a rule fails the regular test run.
describe('committed DVA-C02 content', () => {
    const check = checkContent(readContentFiles());

    it('passes every validation rule', () => {
        expect(check.valid ? [] : check.errors).toEqual([]);
    });

    it('has questions, and cites only sources that have been fetched', () => {
        if (!check.valid) throw new Error('content is invalid');
        const { questions, sources, lock } = check.content;

        expect(questions.length).toBeGreaterThan(0);
        expect(sources.filter((source) => !lock[source.id]).map((source) => source.id)).toEqual([]);
    });

    it('has the domains, topics and lessons the seed file had', () => {
        if (!check.valid) throw new Error('content is invalid');
        const { domains } = buildCatalog(check.content);

        expect(domains.map((domain) => [domain.slug, domain.title, domain.weightPercent])).toEqual([
            ['development-with-aws-services', 'Development with AWS Services', 32],
            ['security', 'Security', 26],
            ['deployment', 'Deployment', 24],
            ['troubleshooting-and-optimization', 'Troubleshooting and Optimization', 18],
        ]);
        expect(
            domains.map((domain) =>
                domain.topics.map((topic) => [topic.slug, topic.lessons.map((lesson) => lesson.slug)]),
            ),
        ).toEqual([
            [
                ['lambda-fundamentals', ['lambda-execution-model']],
                ['api-gateway-integration', ['http-api-lambda-proxy']],
            ],
            [['iam-policy-evaluation', ['iam-evaluation-order']]],
            [],
            [],
        ]);
    });

    it('keeps the lesson text of the seed file', () => {
        if (!check.valid) throw new Error('content is invalid');
        const bodies = buildCatalog(check.content)
            .domains.flatMap((domain) => domain.topics)
            .flatMap((topic) => topic.lessons)
            .map((lesson) => lesson.body.trimEnd());

        expect(bodies).toEqual([
            '# Lambda execution model\n\nLambda runs code in stateless execution environments and scales automatically per event source.',
            '# HTTP API + Lambda proxy\n\nUse proxy integration to pass full request context and return structured responses.',
            '# IAM evaluation order\n\nExplicit deny wins. Then AWS evaluates SCPs, permission boundaries, and identity/resource policies.',
        ]);
    });

    it('gives every option of every question an id, in the order a to e', () => {
        if (!check.valid) throw new Error('content is invalid');

        expect(check.content.questions.map((question) => question.options.map((option) => option.id).join(''))).toEqual(
            check.content.questions.map((question) => 'abcde'.slice(0, question.options.length)),
        );
    });
});
