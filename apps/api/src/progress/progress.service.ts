import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MeProgressResponseDto, QuizMode } from '@aws-learning-platform/types';
import { FindOptionsWhere, MoreThanOrEqual, Repository } from 'typeorm';
import { QuizAttemptEntity, QuizAttemptAnswerEntity } from '../entities';

type ProgressFilters = {
    mode?: QuizMode;
    days?: number;
    recentAttemptsLimit?: number;
};

@Injectable()
export class ProgressService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
    ) { }

    async getMeProgress(userId: string, filters: ProgressFilters = {}): Promise<MeProgressResponseDto> {
        const finishedAtCutoff = typeof filters.days === 'number'
            ? new Date(Date.now() - (filters.days * 24 * 60 * 60 * 1000))
            : null;

        const attemptsWhere: FindOptionsWhere<QuizAttemptEntity> = {
            userId,
            status: 'completed',
            ...(filters.mode ? { mode: filters.mode } : {}),
            ...(finishedAtCutoff ? { finishedAt: MoreThanOrEqual(finishedAtCutoff) } : {}),
        };

        const attemptsCompleted = await this.quizAttemptRepository.count({ where: attemptsWhere });

        const answerTotalsQuery = this.quizAttemptAnswerRepository
            .createQueryBuilder('answer')
            .innerJoin('answer.attempt', 'attempt')
            .where('attempt.userId = :userId', { userId })
            .andWhere('attempt.status = :status', { status: 'completed' })
            .select('COUNT(answer.id)', 'questionsAnswered')
            .addSelect('SUM(CASE WHEN answer.isCorrect = 1 THEN 1 ELSE 0 END)', 'correctAnswers');

        if (filters.mode) {
            answerTotalsQuery.andWhere('attempt.mode = :mode', { mode: filters.mode });
        }

        if (finishedAtCutoff) {
            answerTotalsQuery.andWhere('attempt.finishedAt >= :finishedAtCutoff', { finishedAtCutoff });
        }

        const answerTotals = await answerTotalsQuery.getRawOne<{
            questionsAnswered: string | null;
            correctAnswers: string | null;
        }>();

        const questionsAnswered = Number(answerTotals?.questionsAnswered ?? 0);
        const correctAnswers = Number(answerTotals?.correctAnswers ?? 0);

        const recentAttempts = await this.quizAttemptRepository.find({
            where: attemptsWhere,
            relations: {
                answers: true,
            },
            order: {
                finishedAt: 'DESC',
            },
            take: filters.recentAttemptsLimit ?? 10,
        });

        const domainPerformanceQuery = this.quizAttemptAnswerRepository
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

        if (filters.mode) {
            domainPerformanceQuery.andWhere('attempt.mode = :mode', { mode: filters.mode });
        }

        if (finishedAtCutoff) {
            domainPerformanceQuery.andWhere('attempt.finishedAt >= :finishedAtCutoff', { finishedAtCutoff });
        }

        const domainPerformanceRaw = await domainPerformanceQuery.getRawMany<{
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
            domainPerformance: domainPerformanceRaw.map((domain) => {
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
}
