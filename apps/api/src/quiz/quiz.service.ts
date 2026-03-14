import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
    GetQuizAttemptResponseDto,
    QuizMode,
    FinishQuizAttemptResponseDto,
    StartQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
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
        @InjectRepository(QuizAttemptQuestionEntity)
        private readonly quizAttemptQuestionRepository: Repository<QuizAttemptQuestionEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
        @InjectRepository(QuizAttemptAnswerOptionEntity)
        private readonly quizAttemptAnswerOptionRepository: Repository<QuizAttemptAnswerOptionEntity>,
    ) { }

    async getAttempt(userId: string, attemptId: string): Promise<GetQuizAttemptResponseDto> {
        const attempt = await this.quizAttemptRepository.findOne({
            where: { id: attemptId, userId },
        });

        if (!attempt) {
            throw new NotFoundException(`Quiz attempt ${attemptId} not found`);
        }

        const attemptQuestions = await this.quizAttemptQuestionRepository.find({
            where: { attemptId },
            order: { orderIndex: 'ASC' },
        });

        if (attemptQuestions.length === 0) {
            throw new ConflictException('Attempt question set is not available for this attempt');
        }

        const questionIds = attemptQuestions.map((entry) => entry.questionId);

        const questions = await this.questionRepository.find({
            where: { id: In(questionIds) },
        });
        const questionById = new Map(questions.map((question) => [question.id, question]));

        const options = await this.questionOptionRepository.find({
            where: {
                questionId: In(questionIds),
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

        const answers = await this.quizAttemptAnswerRepository.find({
            where: { attemptId },
            order: { answeredAt: 'ASC' },
        });

        const answerIds = answers.map((answer) => answer.id);
        const selectedOptions = answerIds.length
            ? await this.quizAttemptAnswerOptionRepository.find({
                where: {
                    attemptAnswerId: In(answerIds),
                },
            })
            : [];

        const selectedOptionIdsByAnswerId = new Map<string, string[]>();
        for (const selectedOption of selectedOptions) {
            const current = selectedOptionIdsByAnswerId.get(selectedOption.attemptAnswerId) ?? [];
            current.push(selectedOption.optionId);
            selectedOptionIdsByAnswerId.set(selectedOption.attemptAnswerId, current);
        }

        const correctOptionIdsByQuestionId = new Map<string, string[]>();
        for (const [questionId, questionOptions] of optionsByQuestionId.entries()) {
            correctOptionIdsByQuestionId.set(
                questionId,
                questionOptions
                    .filter((option) => option.isCorrect)
                    .map((option) => option.id),
            );
        }

        const orderedQuestions = attemptQuestions
            .map((attemptQuestion) => {
                const question = questionById.get(attemptQuestion.questionId);
                if (!question) {
                    return null;
                }

                return {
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
                };
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

        const responseAnswers = answers.map((answer) => {
            const question = questionById.get(answer.questionId);

            return {
                questionId: answer.questionId,
                isCorrect: answer.isCorrect,
                scoreAwarded: answer.scoreAwarded,
                selectedOptionIds: selectedOptionIdsByAnswerId.get(answer.id) ?? [],
                correctOptionIds: correctOptionIdsByQuestionId.get(answer.questionId) ?? [],
                explanation: question?.explanation ?? '',
            };
        });

        return {
            attempt: {
                id: attempt.id,
                mode: attempt.mode,
                topicId: attempt.topicId,
                status: attempt.status,
                totalQuestions: attempt.totalQuestions,
                startedAt: attempt.startedAt.toISOString(),
                finishedAt: attempt.finishedAt ? attempt.finishedAt.toISOString() : null,
            },
            questions: orderedQuestions,
            progress: {
                answeredCount: answers.length,
                totalQuestions: attempt.totalQuestions,
            },
            answers: responseAnswers,
        };
    }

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

        const questionInAttempt = await this.quizAttemptQuestionRepository.exists({
            where: {
                attemptId,
                questionId: dto.questionId,
            },
        });

        if (!questionInAttempt) {
            throw new BadRequestException('Question does not belong to this attempt');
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

    async finishAttempt(userId: string, attemptId: string): Promise<FinishQuizAttemptResponseDto> {
        const attempt = await this.quizAttemptRepository.findOne({
            where: { id: attemptId, userId },
        });

        if (!attempt) {
            throw new NotFoundException(`Quiz attempt ${attemptId} not found`);
        }

        if (attempt.status !== 'in_progress') {
            throw new ConflictException('Quiz attempt is already completed');
        }

        const answers = await this.quizAttemptAnswerRepository.find({
            where: { attemptId },
            order: { answeredAt: 'ASC' },
        });

        const answerIds = answers.map((answer) => answer.id);
        const questionIds = [...new Set(answers.map((answer) => answer.questionId))];

        const selectedOptions = answerIds.length
            ? await this.quizAttemptAnswerOptionRepository.find({
                where: {
                    attemptAnswerId: In(answerIds),
                },
            })
            : [];

        const selectedOptionIdsByAnswerId = new Map<string, string[]>();
        for (const selectedOption of selectedOptions) {
            const current = selectedOptionIdsByAnswerId.get(selectedOption.attemptAnswerId) ?? [];
            current.push(selectedOption.optionId);
            selectedOptionIdsByAnswerId.set(selectedOption.attemptAnswerId, current);
        }

        const questions = questionIds.length
            ? await this.questionRepository.find({
                where: { id: In(questionIds) },
            })
            : [];

        const questionById = new Map(questions.map((question) => [question.id, question]));

        const correctOptions = questionIds.length
            ? await this.questionOptionRepository.find({
                where: {
                    questionId: In(questionIds),
                    isCorrect: true,
                },
                order: {
                    sortOrder: 'ASC',
                },
            })
            : [];

        const correctOptionIdsByQuestionId = new Map<string, string[]>();
        for (const correctOption of correctOptions) {
            const current = correctOptionIdsByQuestionId.get(correctOption.questionId) ?? [];
            current.push(correctOption.id);
            correctOptionIdsByQuestionId.set(correctOption.questionId, current);
        }

        const correctCount = answers.reduce((sum, answer) => sum + answer.scoreAwarded, 0);
        const answeredCount = answers.length;
        const scorePercent = attempt.totalQuestions > 0
            ? Math.round((correctCount / attempt.totalQuestions) * 100)
            : 0;

        const finishedAt = new Date();
        attempt.status = 'completed';
        attempt.finishedAt = finishedAt;
        await this.quizAttemptRepository.save(attempt);

        return {
            attempt: {
                id: attempt.id,
                status: attempt.status,
                startedAt: attempt.startedAt.toISOString(),
                finishedAt: finishedAt.toISOString(),
                totalQuestions: attempt.totalQuestions,
            },
            summary: {
                correctCount,
                answeredCount,
                scorePercent,
            },
            review: answers
                .map((answer) => {
                    const question = questionById.get(answer.questionId);
                    if (!question) {
                        return null;
                    }

                    return {
                        questionId: question.id,
                        topicId: question.topicId,
                        prompt: question.prompt,
                        questionType: question.questionType,
                        isCorrect: answer.isCorrect,
                        selectedOptionIds: selectedOptionIdsByAnswerId.get(answer.id) ?? [],
                        correctOptionIds: correctOptionIdsByQuestionId.get(question.id) ?? [],
                        explanation: question.explanation,
                    };
                })
                .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
        };
    }
}
