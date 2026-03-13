import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
    QuizMode,
    StartQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    TopicEntity,
} from '../entities';
import { StartQuizAttemptDto } from './dto/start-quiz-attempt.dto';
import { SubmitQuizAttemptAnswerDto } from './dto/submit-quiz-attempt-answer.dto';

@Injectable()
export class QuizService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(TopicEntity)
        private readonly topicRepository: Repository<TopicEntity>,
        @InjectRepository(QuestionEntity)
        private readonly questionRepository: Repository<QuestionEntity>,
        @InjectRepository(QuestionOptionEntity)
        private readonly questionOptionRepository: Repository<QuestionOptionEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
        @InjectRepository(QuizAttemptAnswerOptionEntity)
        private readonly quizAttemptAnswerOptionRepository: Repository<QuizAttemptAnswerOptionEntity>,
    ) { }

    async startAttempt(userId: string, dto: StartQuizAttemptDto): Promise<StartQuizAttemptResponseDto> {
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

    async submitAnswer(
        userId: string,
        attemptId: string,
        dto: SubmitQuizAttemptAnswerDto,
    ): Promise<SubmitQuizAttemptAnswerResponseDto> {
        const attempt = await this.quizAttemptRepository.findOne({
            where: { id: attemptId, userId },
        });

        if (!attempt) {
            throw new NotFoundException(`Quiz attempt ${attemptId} not found`);
        }

        if (attempt.status !== 'in_progress') {
            throw new ConflictException('Quiz attempt is already completed');
        }

        const existingAnswer = await this.quizAttemptAnswerRepository.findOne({
            where: {
                attemptId,
                questionId: dto.questionId,
            },
        });

        if (existingAnswer) {
            throw new ConflictException('Question already answered for this attempt');
        }

        const question = await this.questionRepository.findOne({
            where: {
                id: dto.questionId,
                isActive: true,
            },
        });

        if (!question) {
            throw new NotFoundException(`Question ${dto.questionId} not found`);
        }

        if (attempt.mode === 'topic' && attempt.topicId && question.topicId !== attempt.topicId) {
            throw new BadRequestException('Question does not belong to this topic attempt scope');
        }

        const selectedOptions = await this.questionOptionRepository.find({
            where: {
                id: In(dto.selectedOptionIds),
                questionId: question.id,
            },
        });

        if (selectedOptions.length !== dto.selectedOptionIds.length) {
            throw new BadRequestException('One or more selected options are invalid for this question');
        }

        if (question.questionType === 'single' && dto.selectedOptionIds.length !== 1) {
            throw new BadRequestException('Single-answer question requires exactly one selected option');
        }

        if (question.questionType === 'multi' && dto.selectedOptionIds.length < 2) {
            throw new BadRequestException('Multi-answer question requires at least two selected options');
        }

        const correctOptions = await this.questionOptionRepository.find({
            where: {
                questionId: question.id,
                isCorrect: true,
            },
            order: {
                sortOrder: 'ASC',
            },
        });

        const correctOptionIds = correctOptions.map((option) => option.id);
        const selectedSet = new Set(dto.selectedOptionIds);
        const correctSet = new Set(correctOptionIds);
        const isCorrect =
            selectedSet.size === correctSet.size
            && [...selectedSet].every((selectedOptionId) => correctSet.has(selectedOptionId));

        const scoreAwarded = isCorrect ? 1 : 0;

        const answer = await this.quizAttemptAnswerRepository.save(
            this.quizAttemptAnswerRepository.create({
                attemptId,
                questionId: question.id,
                isCorrect,
                scoreAwarded,
                answeredAt: new Date(),
            }),
        );

        await this.quizAttemptAnswerOptionRepository.save(
            dto.selectedOptionIds.map((optionId) =>
                this.quizAttemptAnswerOptionRepository.create({
                    attemptAnswerId: answer.id,
                    optionId,
                }),
            ),
        );

        const answeredCount = await this.quizAttemptAnswerRepository.count({
            where: { attemptId },
        });

        return {
            attemptId,
            questionId: question.id,
            isCorrect,
            scoreAwarded,
            selectedOptionIds: dto.selectedOptionIds,
            correctOptionIds,
            explanation: question.explanation,
            progress: {
                answeredCount,
                totalQuestions: attempt.totalQuestions,
            },
        };
    }
}
