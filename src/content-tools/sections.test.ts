import { describe, expect, it } from 'vitest';
import { hashSection, sectionize, sectionHashes } from './sections';

// Mirrors the layout AWS serves at docs.aws.amazon.com/<guide>/<page>.md: a heading line
// followed by its `<a name>` anchor, then body text until the next heading.
const PAGE = `

# Understanding the Lambda execution environment lifecycle
<a name="lambda-runtime-environment"></a>

Lambda invokes your function in an execution environment.

## Cold starts and latency
<a name="cold-start-latency"></a>

When Lambda receives a request it prepares an execution environment.

## Reducing cold starts with Provisioned Concurrency
<a name="cold-starts-pc"></a>

Provisioned concurrency keeps environments initialized.
`;

describe('sectionize', () => {
    it('splits at anchors, keeping each heading with its section', () => {
        const sections = sectionize(PAGE);

        expect(sections.map((section) => section.anchor)).toEqual([
            'lambda-runtime-environment',
            'cold-start-latency',
            'cold-starts-pc',
        ]);
        expect(sections[1]?.text).toBe(
            '## Cold starts and latency\n\nWhen Lambda receives a request it prepares an execution environment.',
        );
    });

    it('falls back to a heading slug when a heading has no anchor', () => {
        const sections = sectionize(
            '# Title\n<a name="page"></a>\n\nIntro.\n\n## Limits and Quotas!\n\nTen per account.\n',
        );

        expect(sections.map((section) => section.anchor)).toEqual(['page', 'limits-and-quotas']);
    });

    it('keeps text before the first heading as _intro', () => {
        const sections = sectionize('Preamble line.\n\n## First\n<a name="first"></a>\n\nBody.\n');

        expect(sections[0]).toEqual({ anchor: '_intro', text: 'Preamble line.' });
    });

    it('ignores heading-like lines inside fenced code blocks', () => {
        const page = '## Deploy\n<a name="deploy"></a>\n\n```bash\n# install dependencies\nnpm ci\n```\n\nDone.\n';

        expect(sectionize(page).map((section) => section.anchor)).toEqual(['deploy']);
    });

    it('omits empty sections', () => {
        expect(sectionize('\n\n## Only\n<a name="only"></a>\n\nBody.\n').map((section) => section.anchor)).toEqual([
            'only',
        ]);
    });
});

describe('sectionize with repeated headings', () => {
    const section = (heading: string, body: string, anchor?: string): string =>
        `## ${heading}\n${anchor ? `<a name="${anchor}"></a>\n` : ''}\n${body}\n`;

    it('keeps the first anchor plain and numbers later ones in document order', () => {
        const page = [section('Example', 'One.'), section('Example', 'Two.'), section('Example', 'Three.')].join('\n');

        expect(sectionize(page).map((s) => s.anchor)).toEqual(['example', 'example-2', 'example-3']);
    });

    it('numbers repeated explicit anchors too', () => {
        const page = [section('A', 'One.', 'dup'), section('B', 'Two.', 'dup')].join('\n');

        expect(sectionize(page).map((s) => s.anchor)).toEqual(['dup', 'dup-2']);
    });

    it('never generates a name that a later explicit anchor already uses', () => {
        const page = [
            section('Example', 'One.'),
            section('Example', 'Two.'),
            section('Other', 'Three.', 'example-2'),
        ].join('\n');
        const anchors = sectionize(page).map((s) => s.anchor);

        expect(anchors).toEqual(['example', 'example-3', 'example-2']);
        expect(new Set(anchors).size).toBe(anchors.length);
    });

    it('detects an edit to the first of two same-named sections', () => {
        const page = (first: string) => [section('Example', first), section('Example', 'Second body.')].join('\n');
        const before = sectionHashes(page('First body.'));
        const after = sectionHashes(page('First body, edited.'));

        expect(Object.keys(before)).toEqual(['example', 'example-2']);
        expect(after.example).not.toBe(before.example);
        expect(after['example-2']).toBe(before['example-2']);
    });
});

describe('hashSection', () => {
    it('ignores trailing whitespace and runs of blank lines', () => {
        expect(hashSection('Line one.   \n\n\n\nLine two.\t')).toBe(hashSection('Line one.\n\nLine two.'));
    });

    it('changes when the wording changes', () => {
        expect(hashSection('Timeout is 15 minutes.')).not.toBe(hashSection('Timeout is 10 minutes.'));
    });
});

describe('sectionHashes', () => {
    it('changes only the edited section hash', () => {
        const before = sectionHashes(PAGE);
        const after = sectionHashes(PAGE.replace('keeps environments initialized', 'keeps environments warm'));

        expect(after['cold-starts-pc']).not.toBe(before['cold-starts-pc']);
        expect(after['cold-start-latency']).toBe(before['cold-start-latency']);
        expect(after['lambda-runtime-environment']).toBe(before['lambda-runtime-environment']);
    });

    it('is unaffected by cosmetic whitespace changes', () => {
        expect(sectionHashes(PAGE.replace(/\n\n/g, '\n\n\n  \n'))).toEqual(sectionHashes(PAGE));
    });
});
