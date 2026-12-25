import { toPercent } from '../percent';
import type { RecommendationConfidence } from './types';

// The weights of the priority score, as the recommendations spec defines them.
const WEAKNESS_WEIGHT = 0.8;
const STALENESS_WEIGHT = 0.2;
const DAYS_UNTIL_FULLY_STALE = 30;

// Knowledge fades, so the longer a topic is left alone the higher it scores: evenly from 0 to 100 over 30 days.
const stalenessScoreOf = (daysSinceLastAttempt: number): number =>
    (Math.min(daysSinceLastAttempt, DAYS_UNTIL_FULLY_STALE) / DAYS_UNTIL_FULLY_STALE) * 100;

export const confidenceOf = (answeredCount: number): RecommendationConfidence => {
    if (answeredCount >= 20) return 'high';
    if (answeredCount >= 8) return 'medium';
    return 'low';
};

type TopicStats = { answeredCount: number; correctCount: number; daysSinceLastAttempt: number };

export const scoreTopic = ({
    answeredCount,
    correctCount,
    daysSinceLastAttempt,
}: TopicStats): { accuracyPercent: number; priorityScore: number; confidence: RecommendationConfidence } => {
    const accuracyPercent = toPercent(correctCount, answeredCount);
    const weaknessScore = 100 - accuracyPercent;
    return {
        accuracyPercent,
        priorityScore: Math.round(
            weaknessScore * WEAKNESS_WEIGHT + stalenessScoreOf(daysSinceLastAttempt) * STALENESS_WEIGHT,
        ),
        confidence: confidenceOf(answeredCount),
    };
};
