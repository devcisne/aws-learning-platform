import type { FinishReason, QuizMode } from './attempt-values';

// Everything the browser receives about an attempt. All of it is built by `toAttemptDto` and `toAnswerResultDto`,
// which decide what may be revealed. Timestamps are milliseconds since the Unix epoch.

// An option as shown while answering: there is no correctness here.
export type OptionDto = { id: string; content: string };

export type QuestionDto = {
    key: string;
    prompt: string;
    questionType: 'single' | 'multi';
    difficulty: 'easy' | 'medium' | 'hard';
    tags: string[];
    topic: { slug: string; title: string };
    domain: { slug: string; title: string };
    // In the order fixed when the attempt started.
    options: OptionDto[];
};

// What is known about an answer. During an exam it is only what was selected.
export type AnswerDto =
    | { feedbackWithheld: true; selectedOptionIds: string[] }
    | {
          feedbackWithheld: false;
          selectedOptionIds: string[];
          isCorrect: boolean;
          correctOptionIds: string[];
          explanation: string;
      };

export type AttemptQuestionDto = { question: QuestionDto; answer: AnswerDto | null };

export type ReviewEntryDto = {
    questionKey: string;
    topicSlug: string;
    domainSlug: string;
    prompt: string;
    questionType: 'single' | 'multi';
    isAnswered: boolean;
    isCorrect: boolean;
    selectedOptionIds: string[];
    correctOptionIds: string[];
    explanation: string;
};

export type DomainResultDto = {
    domainSlug: string;
    domainTitle: string;
    totalQuestions: number;
    correctCount: number;
    accuracyPercent: number;
};

export type ResultDto = {
    correctCount: number;
    answeredCount: number;
    totalQuestions: number;
    scorePercent: number;
    // Ordered by the domains' sortOrder.
    domainBreakdown: DomainResultDto[];
    review: ReviewEntryDto[];
};

type AttemptBaseDto = {
    id: string;
    mode: QuizMode;
    // Only for topic quizzes.
    topicSlug: string | null;
    totalQuestions: number;
    answeredCount: number;
    startedAt: number;
    // Only for exams.
    timeLimitSeconds: number | null;
    expiresAt: number | null;
    // The server's clock when this was built, so the countdown can correct for the browser's clock.
    serverTime: number;
    questions: AttemptQuestionDto[];
};

export type AttemptDto = AttemptBaseDto &
    (
        | { status: 'in_progress'; finishedAt: null; finishReason: null; result: null }
        | { status: 'completed'; finishedAt: number; finishReason: FinishReason; result: ResultDto }
    );

// An attempt that has ended, which is what the summary shows.
export type CompletedAttemptDto = Extract<AttemptDto, { status: 'completed' }>;

// An attempt still being answered, which is what the screen with the questions shows.
export type InProgressAttemptDto = Extract<AttemptDto, { status: 'in_progress' }>;

// A topic on the start form. A topic without questions is listed so the form can say why it cannot be chosen.
export type TopicChoiceDto = { slug: string; title: string; domainTitle: string; hasQuestions: boolean };

// The reply to one answer: the same facts as `AttemptQuestionDto.answer`, plus progress.
export type AnswerResultDto = {
    questionKey: string;
    answer: AnswerDto;
    answeredCount: number;
    totalQuestions: number;
};
