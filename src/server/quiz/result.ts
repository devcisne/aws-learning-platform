import type { AttemptQuestionRow } from './attempt-store';
import type { DomainResultDto, ResultDto, ReviewEntryDto } from './dto';
import { correctOptionIdsOf } from './scoring';

const toPercent = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// Unanswered questions have no selection and count as incorrect.
const toReviewEntry = (row: AttemptQuestionRow): ReviewEntryDto => ({
    questionKey: row.questionKey,
    topicSlug: row.snapshot.topic.slug,
    domainSlug: row.snapshot.domain.slug,
    prompt: row.snapshot.prompt,
    questionType: row.snapshot.questionType,
    isAnswered: row.selectedOptionIds !== null,
    isCorrect: row.isCorrect === true,
    selectedOptionIds: row.selectedOptionIds ?? [],
    correctOptionIds: correctOptionIdsOf(row.snapshot),
    explanation: row.snapshot.explanation,
});

// Domains in the order the snapshots carry, which is the blueprint's, not the order the questions came in.
const toDomainBreakdown = (rows: readonly AttemptQuestionRow[]): DomainResultDto[] => {
    const tallies = new Map<
        string,
        { domain: AttemptQuestionRow['snapshot']['domain']; total: number; correct: number }
    >();
    for (const { snapshot, isCorrect } of rows) {
        const tally = tallies.get(snapshot.domain.slug) ?? { domain: snapshot.domain, total: 0, correct: 0 };
        tally.total += 1;
        tally.correct += isCorrect === true ? 1 : 0;
        tallies.set(snapshot.domain.slug, tally);
    }
    return [...tallies.values()]
        .toSorted((left, right) => left.domain.sortOrder - right.domain.sortOrder)
        .map(({ domain, total, correct }) => ({
            domainSlug: domain.slug,
            domainTitle: domain.title,
            totalQuestions: total,
            correctCount: correct,
            accuracyPercent: toPercent(correct, total),
        }));
};

// The result of a completed attempt, from the attempt's own copies of its questions only.
export const buildResult = (rows: readonly AttemptQuestionRow[]): ResultDto => {
    const correctCount = rows.filter((row) => row.isCorrect === true).length;
    return {
        correctCount,
        answeredCount: rows.filter((row) => row.selectedOptionIds !== null).length,
        totalQuestions: rows.length,
        scorePercent: toPercent(correctCount, rows.length),
        domainBreakdown: toDomainBreakdown(rows),
        review: rows.map(toReviewEntry),
    };
};
