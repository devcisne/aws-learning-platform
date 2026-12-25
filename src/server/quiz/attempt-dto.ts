import type { AttemptQuestionRow, AttemptRow } from './attempt-store';
import type { AnswerDto, AnswerResultDto, AttemptDto, AttemptQuestionDto, QuestionDto } from './dto';
import { buildResult } from './result';
import { correctOptionIdsOf } from './scoring';

// Fields are listed one by one, so one added to the snapshot later reaches the browser only if it is added here.
const toQuestionDto = ({ snapshot }: AttemptQuestionRow): QuestionDto => ({
    key: snapshot.key,
    prompt: snapshot.prompt,
    questionType: snapshot.questionType,
    difficulty: snapshot.difficulty,
    tags: [...snapshot.tags],
    topic: { slug: snapshot.topic.slug, title: snapshot.topic.title },
    domain: { slug: snapshot.domain.slug, title: snapshot.domain.title },
    options: snapshot.options.map(({ id, content }) => ({ id, content })),
});

// Where correctness is revealed. While an exam is in progress it never is, for any question. Otherwise an answered
// question is revealed as soon as it is answered, which is the feedback of topic and mixed quizzes. A question that
// is not answered has no answer here, and its correct options and explanation appear only in the review of a
// completed attempt.
const toAnswerDto = (
    attempt: Pick<AttemptRow, 'mode' | 'status'>,
    row: AttemptQuestionRow,
    selectedOptionIds: string[],
): AnswerDto =>
    attempt.mode === 'exam' && attempt.status === 'in_progress'
        ? { feedbackWithheld: true, selectedOptionIds }
        : {
              feedbackWithheld: false,
              selectedOptionIds,
              isCorrect: row.isCorrect === true,
              correctOptionIds: correctOptionIdsOf(row.snapshot),
              explanation: row.snapshot.explanation,
          };

const toAttemptQuestionDto = (attempt: AttemptRow, row: AttemptQuestionRow): AttemptQuestionDto => ({
    question: toQuestionDto(row),
    answer: row.selectedOptionIds === null ? null : toAnswerDto(attempt, row, row.selectedOptionIds),
});

// The only way an attempt reaches the browser. Everything it shows comes from the attempt's own rows, never from
// the catalog.
export const toAttemptDto = (
    attempt: AttemptRow,
    rows: readonly AttemptQuestionRow[],
    serverTime: number,
): AttemptDto => {
    const base = {
        id: attempt.id,
        mode: attempt.mode,
        topicSlug: attempt.topicSlug,
        totalQuestions: attempt.totalQuestions,
        answeredCount: rows.filter((row) => row.selectedOptionIds !== null).length,
        startedAt: attempt.startedAt,
        timeLimitSeconds: attempt.timeLimitSeconds,
        expiresAt: attempt.expiresAt,
        serverTime,
        questions: rows.map((row) => toAttemptQuestionDto(attempt, row)),
    };
    if (attempt.status === 'in_progress') {
        return { ...base, status: 'in_progress', finishedAt: null, finishReason: null, result: null };
    }
    if (attempt.finishedAt === null || attempt.finishReason === null) {
        // A write that completes an attempt always sets both, so this is a bug, not something a user can cause.
        throw new Error(`Attempt ${attempt.id} is completed but has no finish time or reason.`);
    }
    return {
        ...base,
        status: 'completed',
        finishedAt: attempt.finishedAt,
        finishReason: attempt.finishReason,
        result: buildResult(rows),
    };
};

// The reply to an answer that was just stored. It reveals exactly what reading the attempt would reveal.
export const toAnswerResultDto = (
    attempt: AttemptRow,
    row: AttemptQuestionRow,
    selectedOptionIds: string[],
    answeredCount: number,
): AnswerResultDto => ({
    questionKey: row.questionKey,
    answer: toAnswerDto(attempt, row, selectedOptionIds),
    answeredCount,
    totalQuestions: attempt.totalQuestions,
});
