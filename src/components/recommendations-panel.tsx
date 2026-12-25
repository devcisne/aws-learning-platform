import type { JSX } from 'react';
import { getRecommendations } from '@/server/progress/recommendations';
import { quizDeps } from '@/server/quiz/quiz-deps';
import { RecommendationCards } from './recommendation-cards';

// As `ProgressPanel`: the page passes the user, and a failure is left to Next.js and the page's `StreamedPanel`.
export const RecommendationsPanel = async ({ userId }: { userId: string }): Promise<JSX.Element> => (
    <RecommendationCards data={await getRecommendations(quizDeps(), userId)} />
);
