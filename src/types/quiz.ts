export type QuizMode = 'topic' | 'mixed' | 'exam';
export type QuizAttemptStatus = 'in_progress' | 'completed';
export type QuizFinishReason = 'manual' | 'expired';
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

export type QuizAttemptTiming = {
    timeLimitSeconds: number | null;
    expiresAt: string | null;
};

export type QuizAnswerState =
    | {
          questionId: string;
          selectedOptionIds: string[];
          feedbackWithheld: true;
      }
    | {
          questionId: string;
          selectedOptionIds: string[];
          feedbackWithheld: false;
          isCorrect: boolean;
          scoreAwarded: number;
          correctOptionIds: string[];
          explanation: string;
      };

export type StartQuizAttemptResponseDto = {
    attempt: QuizAttemptTiming & {
        id: string;
        mode: QuizMode;
        topicId: string | null;
        status: QuizAttemptStatus;
        totalQuestions: number;
        startedAt: string;
    };
    questions: QuizQuestion[];
    serverTime: string;
};

export type GetQuizAttemptResponseDto = {
    attempt: QuizAttemptTiming & {
        id: string;
        mode: QuizMode;
        topicId: string | null;
        status: QuizAttemptStatus;
        totalQuestions: number;
        startedAt: string;
        finishedAt: string | null;
        finishReason: QuizFinishReason | null;
    };
    questions: QuizQuestion[];
    progress: {
        answeredCount: number;
        totalQuestions: number;
    };
    answers: QuizAnswerState[];
    result: FinishQuizAttemptResponseDto | null;
    serverTime: string;
};

export type SubmitQuizAttemptAnswerRequestDto = {
    questionId: string;
    selectedOptionIds: string[];
};

export type SubmitQuizAttemptAnswerResponseDto = QuizAnswerState & {
    attemptId: string;
    progress: {
        answeredCount: number;
        totalQuestions: number;
    };
};

export type FinishQuizAttemptResponseDto = {
    attempt: {
        id: string;
        status: QuizAttemptStatus;
        startedAt: string;
        finishedAt: string;
        totalQuestions: number;
        finishReason: QuizFinishReason;
    };
    summary: {
        correctCount: number;
        answeredCount: number;
        scorePercent: number;
        domainBreakdown: Array<{
            domainId: string;
            domainTitle: string;
            totalQuestions: number;
            correctCount: number;
            accuracyPercent: number;
        }>;
    };
    review: Array<{
        questionId: string;
        topicId: string;
        domainId: string;
        isAnswered: boolean;
        prompt: string;
        questionType: QuestionType;
        isCorrect: boolean;
        selectedOptionIds: string[];
        correctOptionIds: string[];
        explanation: string;
    }>;
};
