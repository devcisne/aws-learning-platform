import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FinishQuizAttemptResponseDto } from '@aws-learning-platform/types';
import { In, Repository } from 'typeorm';
import {
    DomainEntity,
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
} from '../../entities';

type DomainBreakdownRow = FinishQuizAttemptResponseDto['summary']['domainBreakdown'][number];

const toPercent = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// Builds the result of a completed attempt. Shared by finish and read so both return the same shape.
@Injectable()
export class QuizAttemptResultBuilder {
    constructor(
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
    ) { }

    async build(attempt: QuizAttemptEntity): Promise<FinishQuizAttemptResponseDto> {
        const attemptQuestions = await this.quizAttemptQuestionRepository.find({
            where: { attemptId: attempt.id },
            order: { orderIndex: 'ASC' },
        });
        const questionIds = attemptQuestions.map((attemptQuestion) => attemptQuestion.questionId);

        const questions = questionIds.length
            ? await this.questionRepository.find({
                where: { id: In(questionIds) },
                relations: { topic: { domain: true } },
            })
            : [];
        const questionById = new Map(questions.map((question) => [question.id, question]));

        const correctOptions = questionIds.length
            ? await this.questionOptionRepository.find({
                where: { questionId: In(questionIds), isCorrect: true },
                order: { sortOrder: 'ASC' },
            })
            : [];
        const correctOptionIdsByQuestionId = new Map<string, string[]>();
        for (const option of correctOptions) {
            correctOptionIdsByQuestionId.set(option.questionId, [
                ...(correctOptionIdsByQuestionId.get(option.questionId) ?? []),
                option.id,
            ]);
        }

        const answers = await this.quizAttemptAnswerRepository.find({ where: { attemptId: attempt.id } });
        const answerByQuestionId = new Map(answers.map((answer) => [answer.questionId, answer]));
        const selectedOptions = answers.length
            ? await this.quizAttemptAnswerOptionRepository.find({
                where: { attemptAnswerId: In(answers.map((answer) => answer.id)) },
            })
            : [];
        const selectedOptionIdsByAnswerId = new Map<string, string[]>();
        for (const selectedOption of selectedOptions) {
            selectedOptionIdsByAnswerId.set(selectedOption.attemptAnswerId, [
                ...(selectedOptionIdsByAnswerId.get(selectedOption.attemptAnswerId) ?? []),
                selectedOption.optionId,
            ]);
        }

        const review = attemptQuestions
            .map((attemptQuestion) => {
                const question = questionById.get(attemptQuestion.questionId);
                if (!question) {
                    return null;
                }

                const answer = answerByQuestionId.get(question.id);
                return {
                    questionId: question.id,
                    topicId: question.topicId,
                    domainId: question.topic.domainId,
                    isAnswered: Boolean(answer),
                    prompt: question.prompt,
                    questionType: question.questionType,
                    isCorrect: answer?.isCorrect ?? false,
                    selectedOptionIds: answer ? (selectedOptionIdsByAnswerId.get(answer.id) ?? []) : [],
                    correctOptionIds: correctOptionIdsByQuestionId.get(question.id) ?? [],
                    explanation: question.explanation,
                };
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

        const correctCount = answers.reduce((sum, answer) => sum + answer.scoreAwarded, 0);

        return {
            attempt: {
                id: attempt.id,
                status: attempt.status,
                startedAt: attempt.startedAt.toISOString(),
                finishedAt: (attempt.finishedAt ?? new Date()).toISOString(),
                totalQuestions: attempt.totalQuestions,
                finishReason: attempt.finishReason ?? 'manual',
            },
            summary: {
                correctCount,
                answeredCount: answers.length,
                scorePercent: toPercent(correctCount, attempt.totalQuestions),
                domainBreakdown: this.buildDomainBreakdown(review, questionById),
            },
            review,
        };
    }

    private buildDomainBreakdown(
        review: Array<{ questionId: string; isCorrect: boolean }>,
        questionById: Map<string, QuestionEntity>,
    ): DomainBreakdownRow[] {
        const rows = new Map<string, { domain: DomainEntity; totalQuestions: number; correctCount: number }>();

        for (const entry of review) {
            const domain = questionById.get(entry.questionId)?.topic.domain;
            if (!domain) {
                continue;
            }

            const row = rows.get(domain.id) ?? { domain, totalQuestions: 0, correctCount: 0 };
            row.totalQuestions += 1;
            row.correctCount += entry.isCorrect ? 1 : 0;
            rows.set(domain.id, row);
        }

        return [...rows.values()]
            .sort((left, right) => left.domain.sortOrder - right.domain.sortOrder)
            .map(({ domain, totalQuestions, correctCount }) => ({
                domainId: domain.id,
                domainTitle: domain.title,
                totalQuestions,
                correctCount,
                accuracyPercent: toPercent(correctCount, totalQuestions),
            }));
    }
}
