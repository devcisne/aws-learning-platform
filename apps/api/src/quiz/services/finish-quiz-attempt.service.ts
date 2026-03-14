import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FinishQuizAttemptResponseDto } from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
} from '../../entities';

@Injectable()
export class FinishQuizAttemptService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(QuestionEntity)
        private readonly questionRepository: Repository<QuestionEntity>,
        @InjectRepository(QuestionOptionEntity)
        private readonly questionOptionRepository: Repository<QuestionOptionEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
        @InjectRepository(QuizAttemptAnswerOptionEntity)
        private readonly quizAttemptAnswerOptionRepository: Repository<QuizAttemptAnswerOptionEntity>,
    ) { }

    async execute(userId: string, attemptId: string): Promise<FinishQuizAttemptResponseDto> {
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
