import { DataSource } from 'typeorm';
import { ExamCode } from '@aws-learning-platform/types';
import {
    DomainEntity,
    ExamEntity,
    LessonEntity,
    QuestionEntity,
    QuestionOptionEntity,
    TopicEntity,
} from '../entities';

type LessonSeed = {
    slug: string;
    title: string;
    summary: string;
    contentMarkdown: string;
    awsDocsUrl: string;
    sortOrder: number;
};

type TopicSeed = {
    slug: string;
    title: string;
    description: string;
    sortOrder: number;
    lessons: LessonSeed[];
};

type DomainSeed = {
    slug: string;
    title: string;
    description: string;
    weightPercent: number;
    sortOrder: number;
    topics: TopicSeed[];
};

type QuestionOptionSeed = {
    content: string;
    isCorrect: boolean;
    sortOrder: number;
};

type QuestionSeed = {
    questionType: 'single' | 'multi';
    prompt: string;
    explanation: string;
    difficulty: 'easy' | 'medium' | 'hard';
    tags: string[];
    options: QuestionOptionSeed[];
};

const DVA_C02_STRUCTURE: DomainSeed[] = [
    {
        slug: 'development-with-aws-services',
        title: 'Development with AWS Services',
        description: 'Core AWS services and application integration patterns.',
        weightPercent: 32,
        sortOrder: 1,
        topics: [
            {
                slug: 'lambda-fundamentals',
                title: 'Lambda Fundamentals',
                description: 'Execution model, event sources, and deployment basics.',
                sortOrder: 1,
                lessons: [
                    {
                        slug: 'lambda-execution-model',
                        title: 'Lambda execution model',
                        summary: 'Understand invocation lifecycle and scaling behavior.',
                        contentMarkdown:
                            '# Lambda execution model\n\nLambda runs code in stateless execution environments and scales automatically per event source.',
                        awsDocsUrl: 'https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html',
                        sortOrder: 1,
                    },
                ],
            },
            {
                slug: 'api-gateway-integration',
                title: 'API Gateway integration',
                description: 'Patterns for building HTTP APIs with Lambda.',
                sortOrder: 2,
                lessons: [
                    {
                        slug: 'http-api-lambda-proxy',
                        title: 'HTTP API Lambda proxy flow',
                        summary: 'Map request/response payloads between API Gateway and Lambda.',
                        contentMarkdown:
                            '# HTTP API + Lambda proxy\n\nUse proxy integration to pass full request context and return structured responses.',
                        awsDocsUrl: 'https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html',
                        sortOrder: 1,
                    },
                ],
            },
        ],
    },
    {
        slug: 'security',
        title: 'Security',
        description: 'Identity, permissions, and secure development practices.',
        weightPercent: 26,
        sortOrder: 2,
        topics: [
            {
                slug: 'iam-policy-evaluation',
                title: 'IAM policy evaluation',
                description: 'Permission boundaries, explicit deny, and evaluation logic.',
                sortOrder: 1,
                lessons: [
                    {
                        slug: 'iam-evaluation-order',
                        title: 'IAM evaluation order',
                        summary: 'Learn how AWS resolves allow/deny across policy types.',
                        contentMarkdown:
                            '# IAM evaluation order\n\nExplicit deny wins. Then AWS evaluates SCPs, permission boundaries, and identity/resource policies.',
                        awsDocsUrl: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html',
                        sortOrder: 1,
                    },
                ],
            },
        ],
    },
];

const DVA_C02_QUESTION_BANK: Record<string, QuestionSeed[]> = {
    'lambda-fundamentals': [
        {
            questionType: 'single',
            prompt:
                'A Lambda function is invoked by an SQS queue and occasionally receives duplicate messages. Which approach should be used?',
            explanation:
                'SQS and Lambda integrations can be at-least-once. Idempotent processing prevents duplicate side effects.',
            difficulty: 'easy',
            tags: ['lambda', 'sqs', 'idempotency'],
            options: [
                { content: 'Store processed message IDs and skip duplicates', isCorrect: true, sortOrder: 1 },
                { content: 'Increase Lambda memory to avoid duplicates', isCorrect: false, sortOrder: 2 },
                { content: 'Disable retries in Lambda service settings', isCorrect: false, sortOrder: 3 },
                { content: 'Set queue retention to 1 minute', isCorrect: false, sortOrder: 4 },
            ],
        },
        {
            questionType: 'multi',
            prompt:
                'A team wants to improve cold start performance for a Java Lambda function. Which actions help? (Select TWO.)',
            explanation:
                'Provisioned concurrency and reducing initialization/package size are common ways to reduce cold-start impact.',
            difficulty: 'medium',
            tags: ['lambda', 'performance', 'cold-start'],
            options: [
                { content: 'Enable provisioned concurrency', isCorrect: true, sortOrder: 1 },
                { content: 'Reduce dependency/package size and init work', isCorrect: true, sortOrder: 2 },
                { content: 'Increase SQS visibility timeout', isCorrect: false, sortOrder: 3 },
                { content: 'Disable CloudWatch logs', isCorrect: false, sortOrder: 4 },
                { content: 'Use larger EBS volumes for Lambda runtime', isCorrect: false, sortOrder: 5 },
            ],
        },
    ],
    'api-gateway-integration': [
        {
            questionType: 'single',
            prompt:
                'Which API Gateway integration type passes the entire HTTP request to Lambda with minimal transformation?',
            explanation:
                'Lambda proxy integration forwards the full request context and expects a specific response schema.',
            difficulty: 'easy',
            tags: ['api-gateway', 'lambda', 'integration'],
            options: [
                { content: 'Lambda proxy integration', isCorrect: true, sortOrder: 1 },
                { content: 'Mock integration', isCorrect: false, sortOrder: 2 },
                { content: 'VPC link integration', isCorrect: false, sortOrder: 3 },
                { content: 'HTTP custom integration with mapping templates only', isCorrect: false, sortOrder: 4 },
            ],
        },
    ],
    'iam-policy-evaluation': [
        {
            questionType: 'multi',
            prompt:
                'A developer has an Allow in an IAM policy but still gets AccessDenied. Which conditions could cause this? (Select TWO.)',
            explanation:
                'Explicit deny anywhere in the evaluation chain and restrictive SCPs can override identity-based allows.',
            difficulty: 'medium',
            tags: ['iam', 'authorization', 'policy-evaluation'],
            options: [
                { content: 'A service control policy denies the action', isCorrect: true, sortOrder: 1 },
                { content: 'Another applicable policy has an explicit Deny', isCorrect: true, sortOrder: 2 },
                { content: 'CloudTrail is disabled in the region', isCorrect: false, sortOrder: 3 },
                { content: 'The role session name is too long', isCorrect: false, sortOrder: 4 },
                { content: 'The IAM user has MFA enabled', isCorrect: false, sortOrder: 5 },
            ],
        },
    ],
};

const assertQuestionFormat = (question: QuestionSeed) => {
    const correctCount = question.options.filter((option) => option.isCorrect).length;

    if (question.questionType === 'single') {
        if (question.options.length !== 4) {
            throw new Error(`[seed] single question must have exactly 4 options: "${question.prompt}"`);
        }
        if (correctCount !== 1) {
            throw new Error(`[seed] single question must have exactly 1 correct option: "${question.prompt}"`);
        }
        return;
    }

    if (question.options.length !== 5) {
        throw new Error(`[seed] multi question must have exactly 5 options: "${question.prompt}"`);
    }
    if (correctCount < 2) {
        throw new Error(`[seed] multi question must have at least 2 correct options: "${question.prompt}"`);
    }
};

export const seedDvaC02Structure = async (dataSource: DataSource): Promise<void> => {
    const examRepo = dataSource.getRepository(ExamEntity);
    const domainRepo = dataSource.getRepository(DomainEntity);
    const topicRepo = dataSource.getRepository(TopicEntity);
    const lessonRepo = dataSource.getRepository(LessonEntity);

    let exam = await examRepo.findOne({ where: { code: ExamCode.DVA_C02 } });

    if (!exam) {
        exam = examRepo.create({
            code: ExamCode.DVA_C02,
            title: 'AWS Certified Developer - Associate',
            description: 'Structured study content for DVA-C02 exam preparation.',
            isActive: true,
        });
        exam = await examRepo.save(exam);
    }

    for (const domainSeed of DVA_C02_STRUCTURE) {
        let domain = await domainRepo.findOne({ where: { examId: exam.id, slug: domainSeed.slug } });

        if (!domain) {
            domain = domainRepo.create({
                examId: exam.id,
                slug: domainSeed.slug,
                title: domainSeed.title,
                description: domainSeed.description,
                weightPercent: domainSeed.weightPercent,
                sortOrder: domainSeed.sortOrder,
            });
            domain = await domainRepo.save(domain);
        }

        for (const topicSeed of domainSeed.topics) {
            let topic = await topicRepo.findOne({ where: { domainId: domain.id, slug: topicSeed.slug } });

            if (!topic) {
                topic = topicRepo.create({
                    domainId: domain.id,
                    slug: topicSeed.slug,
                    title: topicSeed.title,
                    description: topicSeed.description,
                    sortOrder: topicSeed.sortOrder,
                });
                topic = await topicRepo.save(topic);
            }

            for (const lessonSeed of topicSeed.lessons) {
                const existingLesson = await lessonRepo.findOne({
                    where: { topicId: topic.id, slug: lessonSeed.slug },
                });

                if (!existingLesson) {
                    const lesson = lessonRepo.create({
                        topicId: topic.id,
                        slug: lessonSeed.slug,
                        title: lessonSeed.title,
                        summary: lessonSeed.summary,
                        contentMarkdown: lessonSeed.contentMarkdown,
                        awsDocsUrl: lessonSeed.awsDocsUrl,
                        sortOrder: lessonSeed.sortOrder,
                        isPublished: true,
                    });

                    await lessonRepo.save(lesson);
                }
            }
        }
    }
};

export const seedDvaC02QuestionBank = async (dataSource: DataSource): Promise<void> => {
    const topicRepo = dataSource.getRepository(TopicEntity);
    const questionRepo = dataSource.getRepository(QuestionEntity);
    const optionRepo = dataSource.getRepository(QuestionOptionEntity);

    for (const [topicSlug, questions] of Object.entries(DVA_C02_QUESTION_BANK)) {
        const topic = await topicRepo.findOne({ where: { slug: topicSlug } });

        if (!topic) {
            throw new Error(`[seed] Topic not found for question bank seed: ${topicSlug}`);
        }

        for (const questionSeed of questions) {
            assertQuestionFormat(questionSeed);

            let question = await questionRepo.findOne({
                where: {
                    topicId: topic.id,
                    prompt: questionSeed.prompt,
                },
            });

            if (!question) {
                question = questionRepo.create({
                    topicId: topic.id,
                    questionType: questionSeed.questionType,
                    prompt: questionSeed.prompt,
                    explanation: questionSeed.explanation,
                    difficulty: questionSeed.difficulty,
                    tags: questionSeed.tags,
                    isActive: true,
                });
                question = await questionRepo.save(question);
            }

            for (const optionSeed of questionSeed.options) {
                const existingOption = await optionRepo.findOne({
                    where: {
                        questionId: question.id,
                        sortOrder: optionSeed.sortOrder,
                    },
                });

                if (!existingOption) {
                    const option = optionRepo.create({
                        questionId: question.id,
                        content: optionSeed.content,
                        isCorrect: optionSeed.isCorrect,
                        sortOrder: optionSeed.sortOrder,
                    });

                    await optionRepo.save(option);
                }
            }
        }
    }
};
