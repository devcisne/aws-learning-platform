import { UserRole } from '@aws-learning-platform/types';
import { DataSource } from 'typeorm';
import {
    DomainEntity,
    ExamEntity,
    QuestionEntity,
    QuestionOptionEntity,
    QuestionType,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
    QuizMode,
    TopicEntity,
    UserEntity,
} from '../entities';

export type DomainFixtureInput = {
    slug: string;
    weightPercent: number | null;
    sortOrder: number;
    singleQuestions?: number;
    multiQuestions?: number;
};

export type DomainFixture = {
    domain: DomainEntity;
    topic: TopicEntity;
    questions: QuestionEntity[];
};

export const createUser = async (dataSource: DataSource, email = 'student@example.com'): Promise<UserEntity> =>
    dataSource.getRepository(UserEntity).save({
        email,
        name: 'Test Student',
        passwordHash: 'not-a-real-hash',
        role: UserRole.STUDENT,
    });

export const createExam = async (dataSource: DataSource, code = 'dva-c02'): Promise<ExamEntity> =>
    dataSource.getRepository(ExamEntity).save({
        code,
        title: 'AWS Certified Developer - Associate',
        description: null,
        isActive: true,
    });

// single: 4 options, first correct. multi: 5 options, first two correct.
export const createQuestion = async (
    dataSource: DataSource,
    topicId: string,
    questionType: QuestionType,
    index: number,
): Promise<QuestionEntity> => {
    const question = await dataSource.getRepository(QuestionEntity).save({
        topicId,
        questionType,
        prompt: `Question ${index} (${questionType})`,
        explanation: `Explanation ${index}`,
        difficulty: 'medium',
        tags: [],
        isActive: true,
    });

    const optionCount = questionType === 'single' ? 4 : 5;
    const correctCount = questionType === 'single' ? 1 : 2;

    question.options = await dataSource.getRepository(QuestionOptionEntity).save(
        Array.from({ length: optionCount }, (_, sortOrder) => ({
            questionId: question.id,
            content: `Option ${sortOrder + 1}`,
            isCorrect: sortOrder < correctCount,
            sortOrder,
        })),
    );

    return question;
};

export const createDomainWithQuestions = async (
    dataSource: DataSource,
    examId: string,
    input: DomainFixtureInput,
): Promise<DomainFixture> => {
    const domain = await dataSource.getRepository(DomainEntity).save({
        examId,
        slug: input.slug,
        title: `Domain ${input.slug}`,
        description: null,
        weightPercent: input.weightPercent,
        sortOrder: input.sortOrder,
    });

    const topic = await dataSource.getRepository(TopicEntity).save({
        domainId: domain.id,
        slug: `${input.slug}-topic`,
        title: `Topic ${input.slug}`,
        description: null,
        sortOrder: 0,
    });

    const questions: QuestionEntity[] = [];
    const types: QuestionType[] = [
        ...Array<QuestionType>(input.singleQuestions ?? 0).fill('single'),
        ...Array<QuestionType>(input.multiQuestions ?? 0).fill('multi'),
    ];
    for (const [index, questionType] of types.entries()) {
        questions.push(await createQuestion(dataSource, topic.id, questionType, index));
    }

    return { domain, topic, questions };
};

export const correctOptionIds = (question: QuestionEntity): string[] =>
    question.options.filter((option) => option.isCorrect).map((option) => option.id);

export const incorrectOptionIds = (question: QuestionEntity, count: number): string[] =>
    question.options.filter((option) => !option.isCorrect).slice(0, count).map((option) => option.id);

export type AttemptFixtureInput = {
    userId: string;
    questions: QuestionEntity[];
    mode?: QuizMode;
    topicId?: string | null;
    startedAt?: Date;
    timeLimitSeconds?: number | null;
};

// Creates an in-progress attempt with its ordered question set; exam attempts get a deadline.
export const createAttempt = async (dataSource: DataSource, input: AttemptFixtureInput): Promise<QuizAttemptEntity> => {
    const mode = input.mode ?? 'exam';
    const startedAt = input.startedAt ?? new Date();
    const timeLimitSeconds = input.timeLimitSeconds !== undefined
        ? input.timeLimitSeconds
        : mode === 'exam' ? input.questions.length * 120 : null;

    const attempt = await dataSource.getRepository(QuizAttemptEntity).save({
        userId: input.userId,
        mode,
        topicId: input.topicId ?? null,
        status: 'in_progress',
        totalQuestions: input.questions.length,
        startedAt,
        finishedAt: null,
        timeLimitSeconds,
        expiresAt: timeLimitSeconds === null ? null : new Date(startedAt.getTime() + timeLimitSeconds * 1000),
        finishReason: null,
    });

    await dataSource.getRepository(QuizAttemptQuestionEntity).save(
        input.questions.map((question, orderIndex) => ({
            attemptId: attempt.id,
            questionId: question.id,
            orderIndex,
        })),
    );

    return attempt;
};

// Stores an answer directly (bypassing the submit service), scored all-or-nothing.
export const createAnswer = async (
    dataSource: DataSource,
    attemptId: string,
    question: QuestionEntity,
    optionIds: string[],
): Promise<QuizAttemptAnswerEntity> => {
    const correct = new Set(correctOptionIds(question));
    const isCorrect = optionIds.length === correct.size && optionIds.every((id) => correct.has(id));
    const answer = await dataSource.getRepository(QuizAttemptAnswerEntity).save({
        attemptId,
        questionId: question.id,
        isCorrect,
        scoreAwarded: isCorrect ? 1 : 0,
        answeredAt: new Date(),
    });
    await dataSource.getRepository(QuizAttemptAnswerOptionEntity).save(
        optionIds.map((optionId) => ({ attemptAnswerId: answer.id, optionId })),
    );
    return answer;
};
