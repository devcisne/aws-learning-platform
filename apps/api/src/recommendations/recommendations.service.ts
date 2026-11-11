import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
    RecommendationConfidence,
    MeRecommendationsQueryDto,
    MeRecommendationsResponseDto,
} from '@aws-learning-platform/types';
import { Repository } from 'typeorm';
import { QuizAttemptAnswerEntity } from '../entities';
import { QuizAttemptExpiryService } from '../quiz/services/quiz-attempt-expiry.service';

@Injectable()
export class RecommendationsService {
    constructor(
        @InjectRepository(QuizAttemptAnswerEntity)
        private readonly quizAttemptAnswerRepository: Repository<QuizAttemptAnswerEntity>,
        private readonly quizAttemptExpiryService: QuizAttemptExpiryService,
    ) { }

    async getMeRecommendations(
        userId: string,
        query: MeRecommendationsQueryDto = {},
    ): Promise<MeRecommendationsResponseDto> {
        // Abandoned exams past their deadline count as completed attempts.
        await this.quizAttemptExpiryService.finalizeExpiredForUser(userId);

        const limit = this.clamp(query.limit ?? 5, 1, 20);
        const minAnswered = this.clamp(query.minAnswered ?? 3, 1, 100);

        const topicRows = await this.quizAttemptAnswerRepository
            .createQueryBuilder('answer')
            .innerJoin('answer.attempt', 'attempt')
            .innerJoin('answer.question', 'question')
            .innerJoin('question.topic', 'topic')
            .innerJoin('topic.domain', 'domain')
            .where('attempt.userId = :userId', { userId })
            .andWhere('attempt.status = :status', { status: 'completed' })
            .andWhere(query.mode ? 'attempt.mode = :mode' : '1=1', { mode: query.mode })
            .select('topic.id', 'topicId')
            .addSelect('topic.title', 'topicTitle')
            .addSelect('domain.id', 'domainId')
            .addSelect('domain.title', 'domainTitle')
            .addSelect('COUNT(answer.id)', 'answeredCount')
            .addSelect('SUM(CASE WHEN answer.isCorrect = 1 THEN 1 ELSE 0 END)', 'correctCount')
            .addSelect('MAX(answer.answeredAt)', 'lastAnsweredAt')
            .groupBy('topic.id')
            .addGroupBy('topic.title')
            .addGroupBy('domain.id')
            .addGroupBy('domain.title')
            .getRawMany<{
                topicId: string;
                topicTitle: string;
                domainId: string;
                domainTitle: string;
                answeredCount: string;
                correctCount: string | null;
                lastAnsweredAt: string | null;
            }>();

        const consideredTopics = topicRows.length;
        const now = new Date();

        const recommendations = topicRows
            .map((row) => {
                const answeredCount = Number(row.answeredCount);
                const correctCount = Number(row.correctCount ?? 0);
                const accuracyPercent = answeredCount > 0
                    ? Math.round((correctCount / answeredCount) * 100)
                    : 0;

                const lastAnsweredAtDate = row.lastAnsweredAt ? new Date(row.lastAnsweredAt) : null;
                const daysSinceLastAttempt = lastAnsweredAtDate
                    ? Math.floor((now.getTime() - lastAnsweredAtDate.getTime()) / (1000 * 60 * 60 * 24))
                    : null;

                const weaknessScore = 100 - accuracyPercent;
                const volumeScore = this.clamp(Math.log2(answeredCount + 1) * 20, 0, 20);
                const recencyScore = this.getRecencyScore(daysSinceLastAttempt);

                const priorityScore = Math.round(this.clamp(
                    (weaknessScore * 0.6) + (volumeScore * 0.25) + (recencyScore * 0.15),
                    0,
                    100,
                ));

                const confidence: RecommendationConfidence = answeredCount >= 20
                    ? 'high'
                    : answeredCount >= 8
                        ? 'medium'
                        : 'low';

                const rationale = lastAnsweredAtDate
                    ? `${accuracyPercent}% accuracy over ${answeredCount} questions; last attempted ${Math.max(daysSinceLastAttempt ?? 0, 0)} days ago.`
                    : `${accuracyPercent}% accuracy over ${answeredCount} questions; last attempt timing unavailable.`;

                return {
                    topicId: row.topicId,
                    topicTitle: row.topicTitle,
                    domainId: row.domainId,
                    domainTitle: row.domainTitle,
                    priorityScore,
                    confidence,
                    rationale,
                    stats: {
                        answeredCount,
                        correctCount,
                        accuracyPercent,
                        lastAnsweredAt: lastAnsweredAtDate?.toISOString() ?? null,
                        daysSinceLastAttempt,
                    },
                    actions: {
                        reviewTopicHref: `/study/topic/${row.topicId}`,
                        retryQuizHref: `/quiz/start?mode=topic&topicId=${row.topicId}`,
                    },
                };
            })
            .filter((recommendation) => recommendation.stats.answeredCount >= minAnswered)
            .sort((left, right) => {
                if (right.priorityScore !== left.priorityScore) {
                    return right.priorityScore - left.priorityScore;
                }

                if (right.stats.answeredCount !== left.stats.answeredCount) {
                    return right.stats.answeredCount - left.stats.answeredCount;
                }

                return left.topicTitle.localeCompare(right.topicTitle);
            })
            .slice(0, limit);

        return {
            generatedAt: new Date().toISOString(),
            summary: {
                consideredTopics,
                returnedTopics: recommendations.length,
                filtering: {
                    mode: query.mode,
                    minAnswered,
                    limit,
                },
            },
            recommendations,
        };
    }

    private clamp(value: number, min: number, max: number): number {
        return Math.min(Math.max(value, min), max);
    }

    private getRecencyScore(daysSinceLastAttempt: number | null): number {
        if (daysSinceLastAttempt === null) {
            return 0;
        }

        if (daysSinceLastAttempt <= 3) {
            return 20;
        }

        if (daysSinceLastAttempt <= 7) {
            return 14;
        }

        if (daysSinceLastAttempt <= 14) {
            return 8;
        }

        return 4;
    }
}
