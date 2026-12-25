// The fixed vocabulary of an attempt, defined once for the database schema, the input schemas and the DTOs. It
// imports nothing, so browser code may import it and the database layer does not pull in anything else.

export const QUIZ_MODES = ['topic', 'mixed', 'exam'] as const;
export type QuizMode = (typeof QUIZ_MODES)[number];

export const FINISH_REASONS = ['manual', 'expired'] as const;
export type FinishReason = (typeof FINISH_REASONS)[number];
