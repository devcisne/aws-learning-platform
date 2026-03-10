import { DataSource } from 'typeorm';
import { ExamCode } from '@aws-learning-platform/types';
import { DomainEntity, ExamEntity, LessonEntity, TopicEntity } from '../entities';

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

export async function seedDvaC02Structure(dataSource: DataSource): Promise<void> {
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
}
