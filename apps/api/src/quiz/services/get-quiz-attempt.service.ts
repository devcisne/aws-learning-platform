import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { GetQuizAttemptResponseDto, QuizAnswerState } from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
} from '../../entities';
import { QuizAttemptExpiryService } from './quiz-attempt-expiry.service';
import { QuizAttemptResultBuilder } from './quiz-attempt-result.builder';

@Injectable()
export class GetQuizAttemptService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(QuizAttemptQuestionEntity)
        private readonly quizAttemptQuestionRepository: Repository<QuizAttemptQuestionEntity>,
        @InjectRepository(QuestionEntity)
        private readonly questionRepository: Repository<QuestionEntity>,
        @InjectRepository(QuestionOptionEntity)
        private readonly questionOptionRepository: Repository<QuestionOptionEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
        @InjectRepository(QuizAttemptAnswerOptionEntity)
        private readonly quizAttemptAnswerOptionRepository: Repository<QuizAttemptAnswerOptionEntity>,
        private readonly quizAttemptExpiryService: QuizAttemptExpiryService,
        private readonly quizAttemptResultBuilder: QuizAttemptResultBuilder,
    ) { }

    async execute(userId: string, attemptId: string): Promise<GetQuizAttemptResponseDto> {
        const storedAttempt = await this.quizAttemptRepository.findOne({
            where: { id: attemptId, userId },
        });

        if (!storedAttempt) {
            throw new NotFoundException(`Quiz attempt ${attemptId} not found`);
        }

        const attempt = await this.quizAttemptExpiryService.finalizeIfExpired(storedAttempt);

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

        // Exam answers stay blind until the attempt ends, including on reload.
        const feedbackWithheld = attempt.mode === 'exam' && attempt.status === 'in_progress';
        const responseAnswers = answers.map((answer): QuizAnswerState => {
            const selectedOptionIds = selectedOptionIdsByAnswerId.get(answer.id) ?? [];
            if (feedbackWithheld) {
                return { questionId: answer.questionId, selectedOptionIds, feedbackWithheld: true };
            }

            return {
                questionId: answer.questionId,
                selectedOptionIds,
                feedbackWithheld: false,
                isCorrect: answer.isCorrect,
                scoreAwarded: answer.scoreAwarded,
                correctOptionIds: correctOptionIdsByQuestionId.get(answer.questionId) ?? [],
                explanation: questionById.get(answer.questionId)?.explanation ?? '',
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
                finishReason: attempt.finishReason,
                timeLimitSeconds: attempt.timeLimitSeconds,
                expiresAt: attempt.expiresAt?.toISOString() ?? null,
            },
            questions: orderedQuestions,
            progress: {
                answeredCount: answers.length,
                totalQuestions: attempt.totalQuestions,
            },
            answers: responseAnswers,
            result: attempt.status === 'completed' ? await this.quizAttemptResultBuilder.build(attempt) : null,
            serverTime: new Date().toISOString(),
        };
    }
}
