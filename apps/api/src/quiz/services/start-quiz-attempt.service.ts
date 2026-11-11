import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ExamCode, QuizMode, StartQuizAttemptResponseDto } from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    DomainEntity,
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
    TopicEntity,
} from '../../entities';
import { StartQuizAttemptDto } from '../dto/start-quiz-attempt.dto';
import {
    DEFAULT_EXAM_QUESTION_LIMIT,
    DEFAULT_QUESTION_LIMIT,
    SECONDS_PER_EXAM_QUESTION,
} from '../quiz.constants';
import { allocateDomainQuotas } from '../utils/allocate-domain-quotas';

@Injectable()
export class StartQuizAttemptService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(TopicEntity)
        private readonly topicRepository: Repository<TopicEntity>,
        @InjectRepository(QuestionEntity)
        private readonly questionRepository: Repository<QuestionEntity>,
        @InjectRepository(QuestionOptionEntity)
        private readonly questionOptionRepository: Repository<QuestionOptionEntity>,
        @InjectRepository(QuizAttemptQuestionEntity)
        private readonly quizAttemptQuestionRepository: Repository<QuizAttemptQuestionEntity>,
        @InjectRepository(DomainEntity)
        private readonly domainRepository: Repository<DomainEntity>,
    ) { }

    async execute(userId: string, dto: StartQuizAttemptDto): Promise<StartQuizAttemptResponseDto> {
        const requestedMode = dto.mode as QuizMode;
        const limit = dto.limit ?? (requestedMode === 'exam' ? DEFAULT_EXAM_QUESTION_LIMIT : DEFAULT_QUESTION_LIMIT);

        if (requestedMode === 'topic' && !dto.topicId) {
            throw new BadRequestException('topicId is required when mode is topic');
        }

        if (requestedMode !== 'topic' && dto.topicId) {
            throw new BadRequestException('topicId is only allowed when mode is topic');
        }

        if (requestedMode === 'topic') {
            const topicExists = await this.topicRepository.exists({ where: { id: dto.topicId! } });
            if (!topicExists) {
                throw new NotFoundException(`Topic ${dto.topicId} not found`);
            }
        }

        const questions = requestedMode === 'exam'
            ? await this.selectExamQuestions(limit)
            : await this.selectRandomQuestions(limit, requestedMode === 'topic' ? dto.topicId : undefined);

        if (questions.length === 0) {
            throw new BadRequestException('No active questions available for requested quiz scope');
        }

        const startedAt = new Date();
        const timeLimitSeconds = requestedMode === 'exam' ? questions.length * SECONDS_PER_EXAM_QUESTION : null;
        const attempt = await this.quizAttemptRepository.save(
            this.quizAttemptRepository.create({
                userId,
                mode: requestedMode,
                topicId: dto.topicId ?? null,
                status: 'in_progress',
                totalQuestions: questions.length,
                startedAt,
                finishedAt: null,
                timeLimitSeconds,
                expiresAt: timeLimitSeconds === null
                    ? null
                    : new Date(startedAt.getTime() + timeLimitSeconds * 1000),
                finishReason: null,
            }),
        );

        await this.quizAttemptQuestionRepository.save(
            questions.map((question, index) =>
                this.quizAttemptQuestionRepository.create({
                    attemptId: attempt.id,
                    questionId: question.id,
                    orderIndex: index,
                }),
            ),
        );

        const options = await this.questionOptionRepository.find({
            where: {
                questionId: In(questions.map((question) => question.id)),
            },
            order: {
                sortOrder: 'ASC',
            },
        });

        const optionsByQuestionId = new Map<string, QuestionOptionEntity[]>();
        for (const option of options) {
            const list = optionsByQuestionId.get(option.questionId) ?? [];
            list.push(option);
            optionsByQuestionId.set(option.questionId, list);
        }

        return {
            attempt: {
                id: attempt.id,
                mode: attempt.mode,
                topicId: attempt.topicId,
                status: attempt.status,
                totalQuestions: attempt.totalQuestions,
                startedAt: attempt.startedAt.toISOString(),
                timeLimitSeconds: attempt.timeLimitSeconds,
                expiresAt: attempt.expiresAt?.toISOString() ?? null,
            },
            questions: questions.map((question) => ({
                id: question.id,
                topicId: question.topicId,
                questionType: question.questionType,
                prompt: question.prompt,
                difficulty: question.difficulty,
                tags: question.tags,
                options: (optionsByQuestionId.get(question.id) ?? []).map((option) => ({
                    id: option.id,
                    content: option.content,
                    sortOrder: option.sortOrder,
                })),
            })),
            serverTime: new Date().toISOString(),
        };
    }

    private async selectRandomQuestions(limit: number, topicId?: string): Promise<QuestionEntity[]> {
        const questionsQuery = this.questionRepository
            .createQueryBuilder('question')
            .where('question.isActive = :isActive', { isActive: true });

        if (topicId) {
            questionsQuery.andWhere('question.topicId = :topicId', { topicId });
        }

        return questionsQuery
            .orderBy('RANDOM()')
            .take(limit)
            .getMany();
    }

    // Per-domain shares by weight, shortfall topped up at random, then shuffled so domains interleave.
    private async selectExamQuestions(limit: number): Promise<QuestionEntity[]> {
        const domains = await this.domainRepository.find({
            where: { exam: { code: ExamCode.DVA_C02 } },
        });
        const quotas = allocateDomainQuotas(domains, limit);
        const selected: QuestionEntity[] = [];

        for (const [domainId, quota] of quotas) {
            if (quota === 0) {
                continue;
            }

            selected.push(...await this.questionRepository
                .createQueryBuilder('question')
                .innerJoin('question.topic', 'topic')
                .where('question.isActive = :isActive', { isActive: true })
                .andWhere('topic.domainId = :domainId', { domainId })
                .orderBy('RANDOM()')
                .take(quota)
                .getMany());
        }

        const remaining = limit - selected.length;
        if (remaining > 0) {
            const fillQuery = this.questionRepository
                .createQueryBuilder('question')
                .where('question.isActive = :isActive', { isActive: true });

            if (selected.length > 0) {
                fillQuery.andWhere('question.id NOT IN (:...selectedIds)', {
                    selectedIds: selected.map((question) => question.id),
                });
            }

            selected.push(...await fillQuery.orderBy('RANDOM()').take(remaining).getMany());
        }

        return this.shuffle(selected);
    }

    private shuffle<T>(items: T[]): T[] {
        const shuffled = [...items];
        for (let index = shuffled.length - 1; index > 0; index -= 1) {
            const swapIndex = Math.floor(Math.random() * (index + 1));
            [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
        }
        return shuffled;
    }
}
