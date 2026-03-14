import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MeProgressResponseDto } from '@aws-learning-platform/types';
import { Repository } from 'typeorm';
import { QuizAttemptEntity, QuizAttemptAnswerEntity } from '../entities';

@Injectable()
export class ProgressService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
    ) { }

    async getMeProgress(userId: string): Promise<MeProgressResponseDto> {
        const attemptsCompleted = await this.quizAttemptRepository.count({
            where: {
                userId,
                status: 'completed',
            },
        });

        const answerTotals = await this.quizAttemptAnswerRepository
            .createQueryBuilder('answer')
            .innerJoin('answer.attempt', 'attempt')
            .where('attempt.userId = :userId', { userId })
            .andWhere('attempt.status = :status', { status: 'completed' })
            .select('COUNT(answer.id)', 'questionsAnswered')
            .addSelect('SUM(CASE WHEN answer.isCorrect = 1 THEN 1 ELSE 0 END)', 'correctAnswers')
            .getRawOne<{ questionsAnswered: string | null; correctAnswers: string | null }>();

        const questionsAnswered = Number(answerTotals?.questionsAnswered ?? 0);
        const correctAnswers = Number(answerTotals?.correctAnswers ?? 0);

        const recentAttempts = await this.quizAttemptRepository.find({
            where: {
                userId,
                status: 'completed',
            },
            relations: {
                answers: true,
            },
            order: {
                finishedAt: 'DESC',
            },
            take: 10,
        });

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
            .addOrderBy('domain.title', 'ASC')
            .getRawMany<{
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
