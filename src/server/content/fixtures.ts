import type { ContentFiles, Question } from './schemas';

// Small valid content for tests: one domain, one topic, one lesson and no questions.
export const baseContent = (): ContentFiles => ({
    blueprint: {
        examCode: 'dva-c03',
        guide: {
            url: 'https://example.com/guide.html',
            fetchedAt: '2026-12-25',
            pages: [{ url: 'https://example.com/guide.md', sha256: 'g' }],
        },
        domains: [
            {
                slug: 'development-with-aws-services',
                title: 'Development with AWS Services',
                weightPercent: 30,
                sortOrder: 1,
                taskStatements: [
                    {
                        id: '1.2',
                        text: 'Develop code for AWS Lambda.',
                        skills: [{ id: '1.2.2', text: 'Configure Lambda functions.' }],
                    },
                ],
            },
        ],
    },
    structure: {
        title: 'AWS Certified Developer - Associate',
        description: 'Study content.',
        domains: [
            {
                slug: 'development-with-aws-services',
                description: 'Core services.',
                topics: [
                    {
                        slug: 'lambda-fundamentals',
                        title: 'Lambda Fundamentals',
                        description: 'Execution model.',
                        lessons: [
                            {
                                slug: 'lambda-execution-model',
                                title: 'Lambda execution model',
                                summary: 'Lifecycle and scaling.',
                                awsDocsUrl:
                                    'https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html',
                            },
                        ],
                    },
                ],
            },
        ],
    },
    sources: [
        { id: 'lambda-runtime', url: 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md', title: 'Runtime' },
    ],
    lock: {
        'lambda-runtime': {
            url: 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md',
            fetchedAt: '2026-11-12T00:00:00.000Z',
            etag: null,
            lastModified: null,
            sections: { 'cold-starts-pc': 'hash-pc' },
        },
    },
    questions: [],
    lessonBodies: { 'lambda-fundamentals/lambda-execution-model': 'Lambda runs code in stateless environments.\n' },
});

const OPTION_IDS = ['a', 'b', 'c', 'd', 'e'];

// `correct` of five options are correct, the first ones; each has its own id.
export const multiOptions = (correct: number): Question['options'] =>
    OPTION_IDS.map((id, index) => ({ id, content: `Option ${index}`, isCorrect: index < correct }));

export const single = (overrides: Partial<Question> = {}): Question => ({
    key: 'lambda-provisioned-concurrency',
    topicSlug: 'lambda-fundamentals',
    taskStatement: '1.2',
    questionType: 'single',
    difficulty: 'medium',
    prompt: 'Which setting keeps execution environments initialized?',
    explanation: 'Provisioned concurrency pre-initializes environments.',
    tags: ['lambda'],
    options: [
        { id: 'a', content: 'Provisioned concurrency', isCorrect: true },
        { id: 'b', content: 'Reserved concurrency', isCorrect: false },
        { id: 'c', content: 'Larger memory', isCorrect: false },
        { id: 'd', content: 'Longer timeout', isCorrect: false },
    ],
    sources: [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' }],
    ...overrides,
});

export const multi = (overrides: Partial<Question> = {}): Question =>
    single({
        key: 'lambda-multi',
        questionType: 'multi',
        prompt: 'Which? (Select TWO.)',
        options: multiOptions(2),
        ...overrides,
    });
