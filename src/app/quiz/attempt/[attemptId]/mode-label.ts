import type { QuizMode } from '@/server/quiz/attempt-values';

// What a mode is called on the attempt screens, where "topic" and "exam" alone would read as a label of the data.
const MODE_LABELS: Record<QuizMode, string> = {
    topic: 'Topic quiz',
    mixed: 'Mixed quiz',
    exam: 'Timed exam',
};

export const modeLabel = (mode: QuizMode): string => MODE_LABELS[mode];
