import type { AnswerRow } from './attempt-queries';

export type Tally = { answeredCount: number; correctCount: number; lastAnsweredAt: number };

// Answers counted by whatever `keyOf` says they belong to: an attempt, a domain, a topic.
export const tallyBy = (answers: readonly AnswerRow[], keyOf: (answer: AnswerRow) => string): Map<string, Tally> => {
    const tallies = new Map<string, Tally>();
    for (const answer of answers) {
        const key = keyOf(answer);
        const tally = tallies.get(key) ?? { answeredCount: 0, correctCount: 0, lastAnsweredAt: answer.answeredAt };
        tally.answeredCount += 1;
        tally.correctCount += answer.isCorrect ? 1 : 0;
        tally.lastAnsweredAt = Math.max(tally.lastAnsweredAt, answer.answeredAt);
        tallies.set(key, tally);
    }
    return tallies;
};
