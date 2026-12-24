import type { QuizMode } from './quiz';

export type MeProgressResponseDto = {
    summary: {
        attemptsCompleted: number;
        questionsAnswered: number;
        correctAnswers: number;
        accuracyPercent: number;
    };
    recentAttempts: Array<{
        attemptId: string;
        mode: QuizMode;
        topicId: string | null;
        totalQuestions: number;
        answeredCount: number;
        correctCount: number;
        scorePercent: number;
        startedAt: string;
        finishedAt: string;
    }>;
    domainPerformance: Array<{
        domainId: string;
        domainTitle: string;
        answeredCount: number;
        correctCount: number;
        accuracyPercent: number;
    }>;
};

export type MeProgressQueryDto = {
    mode?: QuizMode;
    from?: string;
    to?: string;
    recentLimit?: number;
};

export type RecommendationConfidence = 'low' | 'medium' | 'high';

export type MeRecommendationsQueryDto = {
    limit?: number;
    mode?: QuizMode;
    minAnswered?: number;
};

export type MeRecommendationsResponseDto = {
    generatedAt: string;
    summary: {
        consideredTopics: number;
        returnedTopics: number;
        filtering: {
            mode?: QuizMode;
            minAnswered: number;
            limit: number;
        };
    };
    recommendations: Array<{
        topicId: string;
        topicTitle: string;
        domainId: string;
        domainTitle: string;
        priorityScore: number;
        confidence: RecommendationConfidence;
        rationale: string;
        stats: {
            answeredCount: number;
            correctCount: number;
            accuracyPercent: number;
            lastAnsweredAt: string | null;
            daysSinceLastAttempt: number | null;
        };
        actions: {
            reviewTopicHref: string;
            retryQuizHref: string;
        };
    }>;
};
