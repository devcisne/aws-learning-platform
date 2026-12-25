import type {
    AnswerDto,
    AttemptQuestionDto,
    CompletedAttemptDto,
    InProgressAttemptDto,
    QuestionDto,
    ReviewEntryDto,
} from '@/server/quiz/dto';
import type { FinishReason, QuizMode } from '@/server/quiz/attempt-values';

// Attempts as the server would send them, for the tests of the attempt screen.

export const STARTED_AT = Date.UTC(2026, 10, 11, 10, 0, 0);

export const questionOf = (key: string, questionType: 'single' | 'multi' = 'single'): QuestionDto => ({
    key,
    prompt: `Prompt ${key}`,
    questionType,
    difficulty: 'easy',
    tags: [],
    topic: { slug: 'topic-1', title: 'Topic one' },
    domain: { slug: 'development', title: 'Development' },
    options: ['a', 'b', 'c', 'd'].map((id) => ({ id: `${key}-${id}`, content: `Option ${id} of ${key}` })),
});

export const withheld = (...selectedOptionIds: string[]): AnswerDto => ({ feedbackWithheld: true, selectedOptionIds });

export const revealed = (selectedOptionIds: string[], correctOptionIds: string[]): AnswerDto => ({
    feedbackWithheld: false,
    selectedOptionIds,
    isCorrect: selectedOptionIds.join() === correctOptionIds.join(),
    correctOptionIds,
    explanation: 'Because.',
});

type AttemptOptions = {
    mode?: QuizMode;
    questions?: AttemptQuestionDto[];
    expiresAt?: number | null;
    serverTime?: number;
};

export const inProgress = ({
    mode = 'mixed',
    questions = [
        { question: questionOf('q1'), answer: null },
        { question: questionOf('q2'), answer: null },
    ],
    expiresAt = mode === 'exam' ? STARTED_AT + 3_600_000 : null,
    serverTime = STARTED_AT,
}: AttemptOptions = {}): InProgressAttemptDto => ({
    id: 'attempt-1',
    mode,
    topicSlug: null,
    totalQuestions: questions.length,
    answeredCount: questions.filter(({ answer }) => answer !== null).length,
    startedAt: STARTED_AT,
    timeLimitSeconds: mode === 'exam' ? 3600 : null,
    expiresAt,
    serverTime,
    questions,
    status: 'in_progress',
    finishedAt: null,
    finishReason: null,
    result: null,
});

export const completed = (finishReason: FinishReason = 'manual', mode: QuizMode = 'mixed'): CompletedAttemptDto => {
    const questions: AttemptQuestionDto[] = [
        { question: questionOf('q1'), answer: revealed(['q1-a'], ['q1-a']) },
        { question: questionOf('q2'), answer: null },
    ];
    const review: ReviewEntryDto[] = [
        {
            questionKey: 'q1',
            topicSlug: 'topic-1',
            domainSlug: 'development',
            prompt: 'Answered question',
            questionType: 'single',
            isAnswered: true,
            isCorrect: true,
            selectedOptionIds: ['q1-a'],
            correctOptionIds: ['q1-a'],
            explanation: 'Explanation 1',
        },
        {
            questionKey: 'q2',
            topicSlug: 'topic-2',
            domainSlug: 'security',
            prompt: 'Skipped question',
            questionType: 'single',
            isAnswered: false,
            isCorrect: false,
            selectedOptionIds: [],
            correctOptionIds: ['q2-b'],
            explanation: 'Explanation 2',
        },
    ];
    return {
        ...inProgress({ mode, questions }),
        status: 'completed',
        answeredCount: 1,
        finishedAt: STARTED_AT + 4 * 60_000,
        finishReason,
        result: {
            correctCount: 1,
            answeredCount: 1,
            totalQuestions: 2,
            scorePercent: 50,
            domainBreakdown: [
                {
                    domainSlug: 'development',
                    domainTitle: 'Development with AWS Services',
                    totalQuestions: 1,
                    correctCount: 1,
                    accuracyPercent: 100,
                },
                {
                    domainSlug: 'security',
                    domainTitle: 'Security',
                    totalQuestions: 1,
                    correctCount: 0,
                    accuracyPercent: 0,
                },
            ],
            review,
        },
    };
};
