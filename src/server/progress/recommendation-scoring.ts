import { toPercent } from '../percent';
import type { RecommendationConfidence } from './types';

// The weights of the priority score, as the recommendations spec defines them.
const WEAKNESS_WEIGHT = 0.6;
const VOLUME_WEIGHT = 0.25;
const RECENCY_WEIGHT = 0.15;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

// More recent practice scores higher.
export const recencyScoreOf = (daysSinceLastAttempt: number): number => {
    if (daysSinceLastAttempt <= 3) return 20;
    if (daysSinceLastAttempt <= 7) return 14;
    if (daysSinceLastAttempt <= 14) return 8;
    return 4;
};

export const confidenceOf = (answeredCount: number): RecommendationConfidence => {
    if (answeredCount >= 20) return 'high';
    if (answeredCount >= 8) return 'medium';
    return 'low';
};

export type TopicStats = { answeredCount: number; correctCount: number; daysSinceLastAttempt: number };

export const scoreTopic = ({
    answeredCount,
    correctCount,
    daysSinceLastAttempt,
}: TopicStats): { accuracyPercent: number; priorityScore: number; confidence: RecommendationConfidence } => {
    const accuracyPercent = toPercent(correctCount, answeredCount);
    const weaknessScore = 100 - accuracyPercent;
    const volumeScore = clamp(Math.log2(answeredCount + 1) * 20, 0, 20);
    const recencyScore = recencyScoreOf(daysSinceLastAttempt);
    return {
        accuracyPercent,
        priorityScore: Math.round(
            clamp(
                weaknessScore * WEAKNESS_WEIGHT + volumeScore * VOLUME_WEIGHT + recencyScore * RECENCY_WEIGHT,
                0,
                100,
            ),
        ),
        confidence: confidenceOf(answeredCount),
    };
};
