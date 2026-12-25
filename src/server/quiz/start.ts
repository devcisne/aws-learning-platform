import { randomUUID } from 'node:crypto';
import { attemptQuestions, attempts } from '../db/schema';
import { DomainError } from '../errors';
import { parseInput } from '../parse-input';
import { toAttemptDto } from './attempt-dto';
import { inTransaction, type AttemptQuestionRow, type AttemptRow } from './attempt-store';
import type { AttemptDto } from './dto';
import { SECONDS_PER_EXAM_QUESTION } from './expiry';
import { defaultLimitFor, startAttemptSchema } from './schemas';
import { scopeQuestions, selectQuestions } from './selection';
import { buildSnapshot } from './snapshot';
import type { QuizDeps } from './types';

// Starts an attempt on a random or domain-weighted selection of the catalog's questions and copies each of them
// into it. From then on the attempt does not read the catalog. The attempt and all its questions are stored in one
// transaction, and nothing is stored when no question matches.
export const startAttempt = async (deps: QuizDeps, userId: string, input: unknown): Promise<AttemptDto> => {
    const request = parseInput(startAttemptSchema, input);
    const { mode, topicSlug } = request;
    if (topicSlug !== undefined && !deps.catalog.topicBySlug(topicSlug)) {
        throw new DomainError('not_found', 'Topic not found.');
    }

    const selected = selectQuestions(
        scopeQuestions(deps.catalog),
        deps.catalog.domains,
        { mode, topicSlug, limit: request.limit ?? defaultLimitFor(mode) },
        deps.random,
    );
    if (selected.length === 0) throw new DomainError('invalid', 'There are no questions for this quiz yet.');

    const startedAt = deps.now();
    const timeLimitSeconds = mode === 'exam' ? selected.length * SECONDS_PER_EXAM_QUESTION : null;
    const attempt: AttemptRow = {
        id: randomUUID(),
        userId,
        mode,
        topicSlug: topicSlug ?? null,
        status: 'in_progress',
        totalQuestions: selected.length,
        startedAt,
        finishedAt: null,
        timeLimitSeconds,
        expiresAt: timeLimitSeconds === null ? null : startedAt + timeLimitSeconds * 1000,
        finishReason: null,
    };
    // The position is the order the user sees the questions in, and the options inside each snapshot are already
    // shuffled.
    const rows = selected.map(
        (scoped, position): AttemptQuestionRow => ({
            attemptId: attempt.id,
            position,
            questionKey: scoped.question.key,
            topicSlug: scoped.topic.slug,
            domainSlug: scoped.domain.slug,
            snapshot: buildSnapshot(scoped, deps.random),
            selectedOptionIds: null,
            isCorrect: null,
            answeredAt: null,
        }),
    );

    // One statement for all the questions, at most 65 rows.
    await inTransaction(
        deps.db,
        (tx) => {
            tx.insert(attempts).values(attempt).run();
            tx.insert(attemptQuestions).values(rows).run();
        },
        'immediate',
    );
    return toAttemptDto(attempt, rows, startedAt);
};
