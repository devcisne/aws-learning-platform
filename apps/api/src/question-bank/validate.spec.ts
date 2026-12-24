import { describe, expect, it } from 'vitest';
import { QuestionBankContent, QuestionSeed } from './types';
import { validateBank, ValidationInput } from './validate';

const baseContent = (): Omit<QuestionBankContent, 'questions'> => ({
    blueprint: {
        examCode: 'dva-c02',
        guide: { url: 'https://example.com/guide.pdf', version: '1.3', sha256: 'g', fetchedAt: '2026-11-12T00:00:00.000Z' },
        domains: [{
            slug: 'development-with-aws-services',
            title: 'Development with AWS Services',
            weightPercent: 32,
            sortOrder: 1,
            taskStatements: [{ id: '1.2', text: 'Develop code for AWS Lambda.', knowledge: [], skills: [] }],
        }],
    },
    sources: [{ id: 'lambda-runtime', url: 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md', title: 'Runtime' }],
    lock: {
        'lambda-runtime': {
            url: 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md',
            fetchedAt: '2026-11-12T00:00:00.000Z',
            etag: null,
            lastModified: null,
            sections: { 'cold-starts-pc': 'hash-pc' },
        },
    },
});

const single = (overrides: Partial<QuestionSeed> = {}): QuestionSeed => ({
    key: 'lambda-provisioned-concurrency',
    topicSlug: 'lambda-fundamentals',
    taskStatement: '1.2',
    questionType: 'single',
    difficulty: 'medium',
    prompt: 'Which setting keeps execution environments initialized?',
    explanation: 'Provisioned concurrency pre-initializes environments.',
    tags: ['lambda'],
    options: [
        { content: 'Provisioned concurrency', isCorrect: true },
        { content: 'Reserved concurrency', isCorrect: false },
        { content: 'Larger memory', isCorrect: false },
        { content: 'Longer timeout', isCorrect: false },
    ],
    sources: [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' }],
    ...overrides,
});

const multiOptions = (correct: number) =>
    Array.from({ length: 5 }, (_, index) => ({ content: `Option ${index}`, isCorrect: index < correct }));

const run = (questions: QuestionSeed[]) => {
    const input: ValidationInput = { ...baseContent(), questions, topicSlugs: ['lambda-fundamentals'] };
    return validateBank(input);
};

const rules = (questions: QuestionSeed[]) => run(questions).map((error) => error.rule);

describe('validateBank', () => {
    it('accepts a valid bank', () => {
        expect(run([single(), single({ key: 'lambda-multi', questionType: 'multi', prompt: 'Which? (Select TWO.)', options: multiOptions(2) })])).toEqual([]);
    });

    it.each([
        ['single with 5 options', single({ options: multiOptions(1) })],
        ['single with two correct', single({ options: single().options.map((option, index) => ({ ...option, isCorrect: index < 2 })) })],
        ['multi with one correct', single({ questionType: 'multi', options: multiOptions(1) })],
        ['multi with 4 options', single({ questionType: 'multi', options: multiOptions(2).slice(0, 4) })],
    ])('rejects a format violation: %s', (_label, question) => {
        const errors = run([question]);

        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ key: 'lambda-provisioned-concurrency', rule: 'format' });
    });

    it('rejects a duplicate key', () => {
        expect(rules([single(), single()])).toEqual(['duplicate-key']);
    });

    it('rejects a malformed key', () => {
        expect(rules([single({ key: 'Lambda Question 1' })])).toEqual(['key-format']);
    });

    it('rejects an unknown topic and task statement', () => {
        expect(rules([single({ topicSlug: 'nope', taskStatement: '9.9' })]).sort()).toEqual(['unknown-task-statement', 'unknown-topic']);
    });

    it('rejects a question without citations', () => {
        expect(rules([single({ sources: [] })])).toEqual(['missing-citation']);
    });

    it('rejects a citation of an unlisted source', () => {
        const errors = run([single({ sources: [{ sourceId: 'ghost', anchor: 'x', sha256: 'y' }] })]);

        expect(errors).toEqual([expect.objectContaining({ rule: 'unknown-source', detail: expect.stringContaining('ghost') })]);
    });

    it('rejects a citation of an anchor missing from the lock file', () => {
        const errors = run([single({ sources: [{ sourceId: 'lambda-runtime', anchor: 'nowhere', sha256: 'y' }] })]);

        expect(errors).toEqual([expect.objectContaining({ rule: 'unknown-anchor', detail: expect.stringContaining('lambda-runtime#nowhere') })]);
    });

    it('rejects empty prompt, explanation, and tags', () => {
        expect(rules([single({ prompt: ' ', explanation: '', tags: [] })]).sort()).toEqual(['empty-explanation', 'empty-prompt', 'empty-tags']);
    });

    describe('select-count label', () => {
        const multi = (prompt: string, correct: number) =>
            single({ key: 'lambda-multi', questionType: 'multi', prompt, options: multiOptions(correct) });

        it('accepts matching labels for TWO, THREE and FOUR', () => {
            expect(run([multi('Which? (Select TWO.)', 2)])).toEqual([]);
            expect(run([multi('Which? (Select THREE.)', 3)])).toEqual([]);
            expect(run([multi('Which? (Select FOUR.)', 4)])).toEqual([]);
        });

        it('rejects a multi prompt without a label, stating expected and actual', () => {
            const errors = run([multi('Which actions help?', 2)]);

            expect(errors).toEqual([expect.objectContaining({ key: 'lambda-multi', rule: 'select-count' })]);
            expect(errors[0].detail).toContain('(Select TWO.)');
            expect(errors[0].detail).toContain('none');
        });

        it('rejects a label that does not match the number of correct options', () => {
            const errors = run([multi('Which? (Select TWO.)', 3)]);

            expect(errors).toEqual([expect.objectContaining({ rule: 'select-count' })]);
            expect(errors[0].detail).toContain('(Select THREE.)');
            expect(errors[0].detail).toContain('(Select TWO.)');
        });

        it('rejects a label that is not at the end of the prompt', () => {
            expect(rules([multi('Which? (Select TWO.) Be careful.', 2)])).toEqual(['select-count']);
        });

        it('rejects a select label on a single question', () => {
            const errors = run([single({ prompt: 'Which one? (Select ONE.)' })]);

            expect(errors).toEqual([expect.objectContaining({ rule: 'select-count' })]);
            expect(errors[0].detail).toContain('single');
        });

        it('reports all-correct as a format error, not a select-count error', () => {
            const errors = run([multi('Which? (Select FIVE.)', 5)]);

            expect(errors).toEqual([expect.objectContaining({ rule: 'format' })]);
        });
    });

    it('rejects duplicate option text within a question', () => {
        const options = single().options.map((option, index) => (index === 3 ? { ...option, content: 'Larger memory' } : option));

        expect(rules([single({ options })])).toEqual(['duplicate-option']);
    });

    it('rejects an invalid question type or difficulty', () => {
        expect(rules([single({ difficulty: 'expert' as never })])).toEqual(['invalid-difficulty']);
        expect(rules([single({ questionType: 'ordering' as never })])).toEqual(['invalid-question-type']);
    });
});
