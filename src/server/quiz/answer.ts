import { and, eq } from 'drizzle-orm';
import { attemptQuestions } from '../db/schema';
import { DomainError } from '../errors';
import { parseInput } from '../parse-input';
import { toAnswerResultDto } from './attempt-dto';
import { inTransaction } from '../db/transaction';
import { assertInProgress, countAnswered, loadOwnedAttempt } from './attempt-store';
import type { AnswerResultDto } from './dto';
import { completeIfPastGrace } from './expiry';
import { answerSchema } from './schemas';
import { assertSelectionFits, isSelectionCorrect } from './scoring';
import type { AttemptDeps } from './types';

type AnswerOutcome = { kind: 'expired' } | { kind: 'stored'; result: AnswerResultDto };

// Stores the user's answer to one question of their attempt and scores it against the attempt's own copy of the
// question. In a topic or mixed quiz the first answer is final; in an exam it can be changed until the attempt
// ends. The checks and the write are one transaction, so a finish or another answer cannot slip in between them.
export const answerQuestion = async (deps: AttemptDeps, userId: string, input: unknown): Promise<AnswerResultDto> => {
    const { attemptId, questionKey, selectedOptionIds } = parseInput(answerSchema, input);
    const now = deps.now();

    const outcome = await inTransaction(
        deps.db,
        (tx): AnswerOutcome => {
            const attempt = loadOwnedAttempt(tx, userId, attemptId);
            assertInProgress(attempt);
            // Completing the attempt has to be stored although the answer is refused, so this returns an outcome:
            // throwing would roll the completion back.
            if (completeIfPastGrace(tx, attempt, now)) return { kind: 'expired' };

            const row = tx
                .select()
                .from(attemptQuestions)
                .where(and(eq(attemptQuestions.attemptId, attemptId), eq(attemptQuestions.questionKey, questionKey)))
                .get();
            if (!row) throw new DomainError('invalid', 'This question is not part of the attempt.');
            assertSelectionFits(row.snapshot, selectedOptionIds);
            if (row.selectedOptionIds !== null && attempt.mode !== 'exam') {
                throw new DomainError('conflict', 'This question was already answered.');
            }

            const answered = {
                ...row,
                selectedOptionIds,
                isCorrect: isSelectionCorrect(row.snapshot, selectedOptionIds),
                answeredAt: now,
            };
            tx.update(attemptQuestions)
                .set({
                    selectedOptionIds: answered.selectedOptionIds,
                    isCorrect: answered.isCorrect,
                    answeredAt: answered.answeredAt,
                })
                .where(and(eq(attemptQuestions.attemptId, attemptId), eq(attemptQuestions.position, row.position)))
                .run();
            return {
                kind: 'stored',
                result: toAnswerResultDto(attempt, answered, selectedOptionIds, countAnswered(tx, attemptId)),
            };
        },
        'immediate',
    );

    if (outcome.kind === 'expired') throw new DomainError('conflict', 'The time for this exam has run out.');
    return outcome.result;
};
