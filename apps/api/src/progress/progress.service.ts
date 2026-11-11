import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MeProgressQueryDto, MeProgressResponseDto } from '@aws-learning-platform/types';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { QuizAttemptEntity, QuizAttemptAnswerEntity } from '../entities';
import { QuizAttemptExpiryService } from '../quiz/services/quiz-attempt-expiry.service';

@Injectable()
export class ProgressService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
        private readonly quizAttemptExpiryService: QuizAttemptExpiryService,
    ) { }

    async getMeProgress(userId: string, filters: MeProgressQueryDto = {}): Promise<MeProgressResponseDto> {
        // Abandoned exams past their deadline count as completed attempts.
        await this.quizAttemptExpiryService.finalizeExpiredForUser(userId);

        const recentLimit = filters.recentLimit ?? 10;

        const attemptsCompleted = await this.applyAttemptFilters(
            this.quizAttemptRepository
                .createQueryBuilder('attempt')
                .where('attempt.userId = :userId', { userId })
                .andWhere('attempt.status = :status', { status: 'completed' }),
            filters,
        ).getCount();

        const answerTotals = await this.quizAttemptAnswerRepository
            .createQueryBuilder('answer')
            .innerJoin('answer.attempt', 'attempt')
            .where('attempt.userId = :userId', { userId })
            .andWhere('attempt.status = :status', { status: 'completed' })
            .select('COUNT(answer.id)', 'questionsAnswered')
            .addSelect('SUM(CASE WHEN answer.isCorrect = 1 THEN 1 ELSE 0 END)', 'correctAnswers');

        this.applyAnswerAttemptFilters(answerTotals, filters);

        const answerTotalsRaw = await answerTotals.getRawOne<{
            questionsAnswered: string | null;
            correctAnswers: string | null;
        }>();

        const questionsAnswered = Number(answerTotalsRaw?.questionsAnswered ?? 0);
        const correctAnswers = Number(answerTotalsRaw?.correctAnswers ?? 0);

        const recentAttempts = await this.applyAttemptFilters(
            this.quizAttemptRepository
                .createQueryBuilder('attempt')
                .leftJoinAndSelect('attempt.answers', 'answer')
                .where('attempt.userId = :userId', { userId })
                .andWhere('attempt.status = :status', { status: 'completed' })
                .orderBy('attempt.finishedAt', 'DESC')
                .take(recentLimit),
            filters,
        ).getMany();

        const domainPerformanceRaw = await this.quizAttemptAnswerRepository
            .createQueryBuilder('answer')
            .innerJoin('answer.attempt', 'attempt')
            .innerJoin('answer.question', 'question')
            .innerJoin('question.topic', 'topic')
            .innerJoin('topic.domain', 'domain')
            .where('attempt.userId = :userId', { userId })
            .andWhere('attempt.status = :status', { status: 'completed' })
            .select('domain.id', 'domainId')
            .addSelect('domain.title', 'domainTitle')
            .addSelect('COUNT(answer.id)', 'answeredCount')
            .addSelect('SUM(CASE WHEN answer.isCorrect = 1 THEN 1 ELSE 0 END)', 'correctCount')
            .groupBy('domain.id')
            .addGroupBy('domain.title')
            .orderBy('domain.sortOrder', 'ASC')
            .addOrderBy('domain.title', 'ASC');

        this.applyAnswerAttemptFilters(domainPerformanceRaw, filters);

        const domainPerformanceRows = await domainPerformanceRaw.getRawMany<{
            domainId: string;
            domainTitle: string;
            answeredCount: string;
            correctCount: string | null;
        }>();

        return {
            summary: {
                attemptsCompleted,
                questionsAnswered,
                correctAnswers,
                accuracyPercent: questionsAnswered > 0
                    ? Math.round((correctAnswers / questionsAnswered) * 100)
                    : 0,
            },
            recentAttempts: recentAttempts.map((attempt) => {
                const answeredCount = attempt.answers.length;
                const correctCount = attempt.answers.reduce(
                    (total, answer) => total + (answer.isCorrect ? 1 : 0),
                    0,
                );

                return {
                    attemptId: attempt.id,
                    mode: attempt.mode,
                    topicId: attempt.topicId,
                    totalQuestions: attempt.totalQuestions,
                    answeredCount,
                    correctCount,
                    scorePercent: attempt.totalQuestions > 0
                        ? Math.round((correctCount / attempt.totalQuestions) * 100)
                        : 0,
                    startedAt: attempt.startedAt.toISOString(),
                    finishedAt: (attempt.finishedAt ?? attempt.updatedAt).toISOString(),
                };
            }),
            domainPerformance: domainPerformanceRows.map((domain) => {
                const answeredCount = Number(domain.answeredCount);
                const correctCount = Number(domain.correctCount ?? 0);

                return {
                    domainId: domain.domainId,
                    domainTitle: domain.domainTitle,
                    answeredCount,
                    correctCount,
                    accuracyPercent: answeredCount > 0
                        ? Math.round((correctCount / answeredCount) * 100)
                        : 0,
                };
            }),
        };
    }

    private applyAttemptFilters(
        queryBuilder: SelectQueryBuilder<QuizAttemptEntity>,
        filters: MeProgressQueryDto,
    ): SelectQueryBuilder<QuizAttemptEntity> {
        if (filters.mode) {
            queryBuilder.andWhere('attempt.mode = :mode', { mode: filters.mode });
        }

        if (filters.from) {
            queryBuilder.andWhere('attempt.finishedAt >= :from', { from: filters.from });
        }

        if (filters.to) {
            queryBuilder.andWhere('attempt.finishedAt <= :to', { to: filters.to });
        }

        return queryBuilder;
    }

    private applyAnswerAttemptFilters(
        queryBuilder: SelectQueryBuilder<QuizAttemptAnswerEntity>,
        filters: MeProgressQueryDto,
    ): SelectQueryBuilder<QuizAttemptAnswerEntity> {
        if (filters.mode) {
            queryBuilder.andWhere('attempt.mode = :mode', { mode: filters.mode });
        }

        if (filters.from) {
            queryBuilder.andWhere('attempt.finishedAt >= :from', { from: filters.from });
        }

        if (filters.to) {
            queryBuilder.andWhere('attempt.finishedAt <= :to', { to: filters.to });
        }

        return queryBuilder;
    }
}
