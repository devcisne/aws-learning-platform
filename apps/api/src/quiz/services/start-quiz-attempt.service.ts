import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QuizMode, StartQuizAttemptResponseDto } from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
    TopicEntity,
} from '../../entities';
import { StartQuizAttemptDto } from '../dto/start-quiz-attempt.dto';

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
    ) { }

    async execute(userId: string, dto: StartQuizAttemptDto): Promise<StartQuizAttemptResponseDto> {
        const requestedMode = dto.mode as QuizMode;
        const limit = dto.limit ?? 10;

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

        const questionsQuery = this.questionRepository
            .createQueryBuilder('question')
            .where('question.isActive = :isActive', { isActive: true });

        if (requestedMode === 'topic') {
            questionsQuery.andWhere('question.topicId = :topicId', { topicId: dto.topicId });
        }

        const questions = await questionsQuery
            .orderBy('RANDOM()')
            .take(limit)
            .getMany();

        if (questions.length === 0) {
            throw new BadRequestException('No active questions available for requested quiz scope');
        }

        const attempt = await this.quizAttemptRepository.save(
            this.quizAttemptRepository.create({
                userId,
                mode: requestedMode,
                topicId: dto.topicId ?? null,
                status: 'in_progress',
                totalQuestions: questions.length,
                startedAt: new Date(),
                finishedAt: null,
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
        };
    }
}
