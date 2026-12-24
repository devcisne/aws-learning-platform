import { DataSource } from 'typeorm';
import { ExamCode } from '@aws-learning-platform/types';
import {
    DomainEntity,
    ExamEntity,
    LessonEntity,
    TopicEntity,
} from '../entities';
import { loadQuestionBankContent } from '../question-bank/load-content';
import { seedQuestionBank, SeedQuestionBankSummary } from '../question-bank/seed-question-bank';
import { Blueprint, QuestionBankContent } from '../question-bank/types';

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

// Title, weight, and order come from the exam blueprint; this only adds study structure.
type DomainStructureSeed = {
    slug: string;
    description: string;
    topics: TopicSeed[];
};

const DVA_C02_STRUCTURE: DomainStructureSeed[] = [
    {
        slug: 'development-with-aws-services',
        description: 'Core AWS services and application integration patterns.',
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
        description: 'Identity, permissions, and secure development practices.',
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
    {
        slug: 'deployment',
        description: 'Packaging, testing, and shipping applications with AWS CI/CD services.',
        topics: [],
    },
    {
        slug: 'troubleshooting-and-optimization',
        description: 'Root cause analysis, observability, and performance tuning.',
        topics: [],
    },
];

export const DVA_C02_TOPIC_SLUGS: string[] = DVA_C02_STRUCTURE.flatMap((domain) => domain.topics.map((topic) => topic.slug));

export const seedDvaC02Structure = async (
    dataSource: DataSource,
    blueprint: Blueprint = loadQuestionBankContent().blueprint,
): Promise<void> => {
    const examRepo = dataSource.getRepository(ExamEntity);
    const domainRepo = dataSource.getRepository(DomainEntity);
    const topicRepo = dataSource.getRepository(TopicEntity);
    const lessonRepo = dataSource.getRepository(LessonEntity);

    const blueprintSlugs = new Set(blueprint.domains.map((domain) => domain.slug));
    const unknownDomain = DVA_C02_STRUCTURE.find((domainSeed) => !blueprintSlugs.has(domainSeed.slug));
    if (unknownDomain) {
        throw new Error(`[seed] Structure domain "${unknownDomain.slug}" is not in the exam blueprint`);
    }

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

    const structureBySlug = new Map(DVA_C02_STRUCTURE.map((domainSeed) => [domainSeed.slug, domainSeed]));

    for (const blueprintDomain of blueprint.domains) {
        const domainSeed = structureBySlug.get(blueprintDomain.slug);
        const fields = {
            title: blueprintDomain.title,
            description: domainSeed?.description ?? null,
            weightPercent: blueprintDomain.weightPercent,
            sortOrder: blueprintDomain.sortOrder,
        };
        let domain = await domainRepo.findOne({ where: { examId: exam.id, slug: blueprintDomain.slug } });

        if (!domain) {
            domain = await domainRepo.save(domainRepo.create({ examId: exam.id, slug: blueprintDomain.slug, ...fields }));
        } else if (Object.entries(fields).some(([key, value]) => domain![key as keyof typeof fields] !== value)) {
            domain = await domainRepo.save(Object.assign(domain, fields));
        }

        for (const topicSeed of domainSeed?.topics ?? []) {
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

// Questions live in apps/api/content/dva-c02/questions and are upserted by stable key.
export const seedDvaC02QuestionBank = async (
    dataSource: DataSource,
    content: QuestionBankContent = loadQuestionBankContent(),
): Promise<SeedQuestionBankSummary> => seedQuestionBank(dataSource, content);
