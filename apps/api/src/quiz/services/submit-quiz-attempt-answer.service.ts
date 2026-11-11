import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { SubmitQuizAttemptAnswerResponseDto } from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
} from '../../entities';
import { SubmitQuizAttemptAnswerDto } from '../dto/submit-quiz-attempt-answer.dto';
import { QuizAttemptExpiryService } from './quiz-attempt-expiry.service';

@Injectable()
export class SubmitQuizAttemptAnswerService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(QuestionEntity)
        private readonly questionRepository: Repository<QuestionEntity>,
        @InjectRepository(QuestionOptionEntity)
        private readonly questionOptionRepository: Repository<QuestionOptionEntity>,
        @InjectRepository(QuizAttemptQuestionEntity)
        private readonly quizAttemptQuestionRepository: Repository<QuizAttemptQuestionEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
        private readonly quizAttemptExpiryService: QuizAttemptExpiryService,
    ) { }

    async execute(
        userId: string,
        attemptId: string,
        dto: SubmitQuizAttemptAnswerDto,
    ): Promise<SubmitQuizAttemptAnswerResponseDto> {
        const storedAttempt = await this.quizAttemptRepository.findOne({
            where: { id: attemptId, userId },
        });

        if (!storedAttempt) {
            throw new NotFoundException(`Quiz attempt ${attemptId} not found`);
        }

        if (storedAttempt.status !== 'in_progress') {
            throw new ConflictException('Quiz attempt is already completed');
        }

        const attempt = await this.quizAttemptExpiryService.finalizeIfExpired(storedAttempt);
        if (attempt.status !== 'in_progress') {
            throw new ConflictException('Exam time has expired');
        }

        const isExam = attempt.mode === 'exam';

        const existingAnswer = await this.quizAttemptAnswerRepository.findOne({
            where: {
                attemptId,
                questionId: dto.questionId,
            },
        });

        // Exam answers can be changed until the attempt ends; other modes lock after the first answer.
        if (existingAnswer && !isExam) {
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

        await this.quizAttemptAnswerRepository.manager.transaction(async (manager) => {
            const answerRepository = manager.getRepository(QuizAttemptAnswerEntity);
            const answerOptionRepository = manager.getRepository(QuizAttemptAnswerOptionEntity);

            let answerId: string;
            if (existingAnswer) {
                await answerOptionRepository.delete({ attemptAnswerId: existingAnswer.id });
                await answerRepository.update(
                    { id: existingAnswer.id },
                    { isCorrect, scoreAwarded, answeredAt: new Date() },
                );
                answerId = existingAnswer.id;
            } else {
                const answer = await answerRepository.save(
                    answerRepository.create({
                        attemptId,
                        questionId: question.id,
                        isCorrect,
                        scoreAwarded,
                        answeredAt: new Date(),
                    }),
                );
                answerId = answer.id;
            }

            await answerOptionRepository.save(
                dto.selectedOptionIds.map((optionId) =>
                    answerOptionRepository.create({
                        attemptAnswerId: answerId,
                        optionId,
                    }),
                ),
            );
        });

        const answeredCount = await this.quizAttemptAnswerRepository.count({
            where: { attemptId },
        });

        const progress = {
            answeredCount,
            totalQuestions: attempt.totalQuestions,
        };

        if (isExam) {
            return {
                attemptId,
                questionId: question.id,
                selectedOptionIds: dto.selectedOptionIds,
                feedbackWithheld: true,
                progress,
            };
        }

        return {
            attemptId,
            questionId: question.id,
            selectedOptionIds: dto.selectedOptionIds,
            feedbackWithheld: false,
            isCorrect,
            scoreAwarded,
            correctOptionIds,
            explanation: question.explanation,
            progress,
        };
    }
}
