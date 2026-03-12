export type QuizMode = 'topic' | 'mixed' | 'exam';
export type QuizAttemptStatus = 'in_progress' | 'completed';
export type QuestionType = 'single' | 'multi';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

export type QuizQuestionOption = {
    id: string;
    content: string;
    sortOrder: number;
};

export type QuizQuestion = {
    id: string;
    topicId: string;
    questionType: QuestionType;
    prompt: string;
    difficulty: QuestionDifficulty;
    tags: string[];
    options: QuizQuestionOption[];
};

export type StartQuizAttemptRequestDto = {
    mode: QuizMode;
    topicId?: string;
    limit?: number;
};

export type StartQuizAttemptResponseDto = {
    attempt: {
        id: string;
        mode: QuizMode;
        topicId: string | null;
        status: QuizAttemptStatus;
        totalQuestions: number;
        startedAt: string;
    };
    questions: QuizQuestion[];
};
