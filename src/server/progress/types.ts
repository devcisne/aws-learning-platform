import type { QuizMode } from '../quiz/attempt-values';
import type { QuizDeps } from '../quiz/types';

// What progress and recommendations depend on: the clock decides which exams are overdue and how long ago an answer
// was, and the catalog supplies current titles. Randomness has no part in either.
export type ProgressDeps = Pick<QuizDeps, 'db' | 'catalog' | 'now'>;

// Everything below is what the pages show. Timestamps are milliseconds since the Unix epoch.

export type ProgressSummary = {
    attemptsCompleted: number;
    questionsAnswered: number;
    correctAnswers: number;
    accuracyPercent: number;
};

export type RecentAttempt = {
    attemptId: string;
    mode: QuizMode;
    totalQuestions: number;
    correctCount: number;
    // Of the questions the attempt had, so an unanswered question counts against it.
    scorePercent: number;
    finishedAt: number;
};

export type DomainPerformance = {
    domainSlug: string;
    domainTitle: string;
    answeredCount: number;
    correctCount: number;
    accuracyPercent: number;
};

export type Progress = {
    summary: ProgressSummary;
    // Newest first.
    recentAttempts: RecentAttempt[];
    // In the blueprint's order. A domain that has since left the catalog comes after the others.
    domainPerformance: DomainPerformance[];
};

export type RecommendationConfidence = 'low' | 'medium' | 'high';

export type Recommendation = {
    topicSlug: string;
    topicTitle: string;
    domainSlug: string;
    domainTitle: string;
    priorityScore: number;
    confidence: RecommendationConfidence;
    rationale: string;
    stats: {
        answeredCount: number;
        correctCount: number;
        accuracyPercent: number;
        lastAnsweredAt: number;
        daysSinceLastAttempt: number;
    };
    actions: {
        reviewTopicHref: string;
        retryQuizHref: string;
    };
};

export type Recommendations = {
    generatedAt: number;
    summary: {
        // Topics of the catalog the user has answered anything in, before `minAnswered` is applied.
        consideredTopics: number;
        returnedTopics: number;
        filtering: { mode: QuizMode | undefined; minAnswered: number; limit: number };
    };
    recommendations: Recommendation[];
};
