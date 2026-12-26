import { describe, expect, it } from 'vitest';
import { baseContent, single } from './fixtures';
import { checkContent, parseContent, type ContentFileTexts } from './load-content';

const json = (value: unknown): string => JSON.stringify(value, null, 2);

// Content as it lies on disk: one text per file.
const filesOf = (content = baseContent()): Record<string, string> => ({
    'blueprint.json': json(content.blueprint),
    'structure.json': json(content.structure),
    'sources.json': json(content.sources),
    'sources.lock.json': json(content.lock),
    'questions/lambda.json': json(content.questions),
    ...Object.fromEntries(Object.entries(content.lessonBodies).map(([id, body]) => [`lessons/${id}.md`, body])),
});

const without = (files: ContentFileTexts, ...names: string[]): ContentFileTexts =>
    Object.fromEntries(Object.entries(files).filter(([name]) => !names.includes(name)));

const errorsOf = (files: ContentFileTexts) => {
    const result = parseContent(files);
    if (result.ok) throw new Error('expected the files to be rejected');
    return result.errors;
};

describe('parseContent', () => {
    it('reads every kind of file, keeping lesson Markdown as written', () => {
        const content = { ...baseContent(), questions: [single()] };

        expect(parseContent(filesOf(content))).toEqual({ ok: true, value: content });
    });

    it('concatenates question files in file-name order', () => {
        const files = {
            ...filesOf(),
            'questions/b.json': json([single({ key: 'second' })]),
            'questions/a.json': json([single({ key: 'first' })]),
        };
        const result = parseContent(files);

        expect(result.ok && result.value.questions.map((question) => question.key)).toEqual(['first', 'second']);
    });

    it('treats a missing sources file and lock file as empty', () => {
        const result = parseContent(without(filesOf(), 'sources.json', 'sources.lock.json'));

        expect(result.ok && [result.value.sources, result.value.lock]).toEqual([[], {}]);
    });

    it('reports a missing required file by name', () => {
        expect(errorsOf(without(filesOf(), 'structure.json'))).toEqual([
            { subject: 'structure.json', rule: 'schema', detail: 'structure.json is missing' },
        ]);
    });

    it('reports invalid JSON with the file name', () => {
        const errors = errorsOf({ ...filesOf(), 'blueprint.json': '{ "examCode": ' });

        expect(errors).toMatchObject([{ subject: 'blueprint.json', rule: 'schema' }]);
        expect(errors[0]?.detail).toContain('blueprint.json: invalid JSON');
    });

    it('reports the file and field of a malformed structure', () => {
        const structure = baseContent().structure;
        const topic = structure.domains[0]?.topics[0];
        if (!topic) throw new Error('fixture has a topic');
        const broken = { ...structure, domains: [{ ...structure.domains[0], topics: [{ ...topic, title: 7 }] }] };

        const errors = errorsOf({ ...filesOf(), 'structure.json': json(broken) });

        expect(errors).toMatchObject([{ subject: 'structure.json', rule: 'schema' }]);
        expect(errors[0]?.detail).toMatch(/^structure\.json domains\.0\.topics\.0\.title: /);
    });

    // The exam split is worked out with whole-number arithmetic, so a fraction must be refused where it is read.
    it.each([32.5, -1])('rejects a domain weight of %s in the blueprint', (weightPercent) => {
        const blueprint = baseContent().blueprint;
        const broken = { ...blueprint, domains: [{ ...blueprint.domains[0], weightPercent }] };

        const errors = errorsOf({ ...filesOf(), 'blueprint.json': json(broken) });

        expect(errors).toMatchObject([{ subject: 'blueprint.json', rule: 'schema' }]);
        expect(errors[0]?.detail).toMatch(/^blueprint\.json domains\.0\.weightPercent: /);
    });

    describe('the blueprint shape', () => {
        const blueprint = baseContent().blueprint;
        const blueprintErrors = (broken: unknown): string => {
            const errors = errorsOf({ ...filesOf(), 'blueprint.json': json(broken) });
            expect(errors).toMatchObject([{ subject: 'blueprint.json', rule: 'schema' }]);
            return errors.map((error) => error.detail).join('\n');
        };
        const withTaskStatement = (taskStatement: unknown) => ({
            ...blueprint,
            domains: [{ ...blueprint.domains[0], taskStatements: [taskStatement] }],
        });

        it('reads task statements with skills that have an id and a text', () => {
            const result = parseContent(filesOf());

            expect(result.ok && result.value.blueprint.domains[0]?.taskStatements[0]?.skills).toEqual([
                { id: '1.2.2', text: 'Configure Lambda functions.' },
            ]);
        });

        it('rejects a skill written as a bare string, as the DVA-C02 blueprint had it', () => {
            const detail = blueprintErrors(withTaskStatement({ id: '1.2', text: 'Lambda.', skills: ['Configure'] }));

            expect(detail).toMatch(/domains\.0\.taskStatements\.0\.skills\.0/);
        });

        it('rejects a skill without an id', () => {
            const detail = blueprintErrors(withTaskStatement({ id: '1.2', text: 'Lambda.', skills: [{ text: 'x' }] }));

            expect(detail).toMatch(/skills\.0\.id/);
        });

        it('rejects the "knowledge" list, which DVA-C03 does not have', () => {
            const detail = blueprintErrors(
                withTaskStatement({ id: '1.2', text: 'Lambda.', knowledge: ['Idempotency'], skills: [] }),
            );

            expect(detail).toContain('knowledge');
        });

        it.each([['version'], ['sha256']])('rejects "%s" on the guide, which is now a list of pages', (field) => {
            const detail = blueprintErrors({ ...blueprint, guide: { ...blueprint.guide, [field]: 'x' } });

            expect(detail).toContain(field);
        });

        it('rejects a guide without pages', () => {
            const guide = { url: blueprint.guide.url, fetchedAt: blueprint.guide.fetchedAt };

            expect(blueprintErrors({ ...blueprint, guide })).toMatch(/guide\.pages/);
        });

        it('rejects a page without a hash', () => {
            const guide = { ...blueprint.guide, pages: [{ url: 'https://example.com/guide.md' }] };

            expect(blueprintErrors({ ...blueprint, guide })).toMatch(/guide\.pages\.0\.sha256/);
        });
    });

    it('rejects a misspelled field instead of ignoring it', () => {
        const blueprint = { ...baseContent().blueprint, examcode: 'x' };

        const errors = errorsOf({ ...filesOf(), 'blueprint.json': json(blueprint) });

        expect(errors.map((error) => error.detail).join('\n')).toContain('examcode');
    });

    describe('questions', () => {
        const withOptions = (options: unknown): Record<string, string> => ({
            ...filesOf(),
            'questions/lambda.json': json([{ ...single(), options }]),
        });

        it('names the question key, file and field of an option without an id', () => {
            const options = single().options.map((option, index) =>
                index === 1 ? { content: option.content, isCorrect: option.isCorrect } : option,
            );

            const errors = errorsOf(withOptions(options));

            expect(errors).toMatchObject([{ subject: 'lambda-provisioned-concurrency', rule: 'schema' }]);
            expect(errors[0]?.detail).toMatch(/^questions\/lambda\.json options\.1\.id: /);
        });

        it('rejects an option id that is not lowercase letters', () => {
            const options = single().options.map((option, index) => (index === 0 ? { ...option, id: 'A1' } : option));

            const errors = errorsOf(withOptions(options));

            expect(errors).toMatchObject([{ rule: 'schema' }]);
            expect(errors[0]?.detail).toContain('options.0.id');
        });

        it('keeps the rule names for an invalid question type and difficulty', () => {
            const files = {
                ...filesOf(),
                'questions/lambda.json': json([{ ...single(), questionType: 'ordering', difficulty: 'expert' }]),
            };

            expect(errorsOf(files).map((error) => error.rule)).toEqual(['invalid-question-type', 'invalid-difficulty']);
        });

        it('falls back to the position when a question has no key', () => {
            const keyless = { ...single(), key: undefined };

            const errors = errorsOf({ ...filesOf(), 'questions/lambda.json': json([single(), keyless]) });

            expect(errors[0]?.subject).toBe('questions/lambda.json[1]');
        });

        it('reports a question file that is not a list', () => {
            expect(errorsOf({ ...filesOf(), 'questions/lambda.json': '{}' })).toEqual([
                expect.objectContaining({ subject: 'questions/lambda.json', rule: 'schema' }),
            ]);
        });

        it('reports every malformed question, not only the first', () => {
            const files = {
                ...filesOf(),
                'questions/lambda.json': json([
                    { ...single(), key: 'one', prompt: 1 },
                    { ...single(), key: 'two', tags: 'x' },
                ]),
            };

            expect(errorsOf(files).map((error) => error.subject)).toEqual(['one', 'two']);
        });
    });
});

describe('checkContent', () => {
    it('accepts valid content', () => {
        expect(checkContent(filesOf({ ...baseContent(), questions: [single()] })).valid).toBe(true);
    });

    it('applies the validation rules to parsed content', () => {
        const check = checkContent({ ...filesOf(), 'lessons/lambda-fundamentals/extra.md': 'Extra.\n' });

        expect(check).toMatchObject({
            valid: false,
            errors: [{ subject: 'lambda-fundamentals/extra', rule: 'orphan-lesson-file' }],
        });
    });

    it('has no content to return when a file cannot be parsed', () => {
        expect(checkContent({ ...filesOf(), 'blueprint.json': '[' })).toMatchObject({ valid: false, content: null });
    });
});
