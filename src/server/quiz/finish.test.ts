import { beforeEach, describe, expect, it } from 'vitest';
import { answerQuestion } from './answer';
import { finalizeOverdueExams } from './finalize-overdue-exams';
import { finishAttempt } from './finish';
import { readAttempt } from './read';
import { startAttempt } from './start';
import {
    catalogOf,
    correctIds,
    createTestQuizDeps,
    failureOf,
    fakeClock,
    MINUTE,
    OTHER_USER_ID,
    SECOND,
    START,
    storedAttempt,
    USER_ID,
} from './test-support';
import type { QuizDeps } from './types';

// development-0 is a single question and development-1 a multi question. An exam of the two lasts 240 seconds.
const DEADLINE = START + 4 * MINUTE;

describe('finishAttempt', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;

    const finish = (attemptId: string, userId = USER_ID) => finishAttempt(deps, userId, { attemptId });

    beforeEach(() => {
        clock.set(START);
        deps = createTestQuizDeps({ catalog: catalogOf([2, 0, 0, 0]), now: clock.now });
    });

    it('records a manual finish before the deadline', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        clock.set(START + 90 * SECOND);

        const attempt = await finish(id);

        expect(attempt).toMatchObject({ status: 'completed', finishReason: 'manual', finishedAt: START + 90 * SECOND });
        expect(attempt.result?.domainBreakdown).toHaveLength(1);
        expect(attempt.result?.review).toHaveLength(2);
        expect(storedAttempt(deps.db, id)).toMatchObject({ status: 'completed', finishReason: 'manual' });
    });

    it('finishes an exam past its deadline as expired with a result', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        clock.set(START + 30 * MINUTE);

        const attempt = await finish(id);

        expect(attempt).toMatchObject({ status: 'completed', finishReason: 'expired', finishedAt: DEADLINE });
        expect(attempt.result?.scorePercent).toBe(0);
    });

    it('records an expired finish when the client auto-finishes at the deadline, inside the grace window', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        clock.set(DEADLINE + SECOND);

        const attempt = await finish(id);

        expect(attempt).toMatchObject({ status: 'completed', finishReason: 'expired', finishedAt: DEADLINE });
    });

    describe('an automatic finish, sent by the page when its countdown reaches zero', () => {
        const finishAutomatically = (attemptId: string) => finishAttempt(deps, USER_ID, { attemptId, automatic: true });

        it('ends the exam as expired once the deadline has been reached', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(DEADLINE + SECOND);

            const attempt = await finishAutomatically(id);

            expect(attempt).toMatchObject({ status: 'completed', finishReason: 'expired', finishedAt: DEADLINE });
        });

        it('is refused as a conflict before the deadline, and changes nothing', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
            clock.set(DEADLINE - SECOND);
            const stored = storedAttempt(deps.db, id);

            const failure = await failureOf(finishAutomatically(id));

            expect(failure.code).toBe('conflict');
            expect(storedAttempt(deps.db, id)).toEqual(stored);
            expect(stored.status).toBe('in_progress');
        });

        it('is refused for a quiz that has no deadline', async () => {
            const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
            clock.set(START + 24 * 60 * MINUTE);

            const failure = await failureOf(finishAutomatically(id));

            expect(failure.code).toBe('conflict');
            expect(storedAttempt(deps.db, id).status).toBe('in_progress');
        });
    });

    it('shows the options of every question in the order they had during the attempt', async () => {
        const { id, questions } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        const optionOrder = (attempt: { questions: typeof questions }): string[][] =>
            attempt.questions.map(({ question }) => question.options.map((option) => option.id));
        const during = optionOrder({ questions });

        const finished = await finish(id);

        expect(optionOrder(finished)).toEqual(during);
        expect(optionOrder(await readAttempt(deps, USER_ID, { attemptId: id }))).toEqual(during);
    });

    it('records a manual finish just before the deadline', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        clock.set(DEADLINE - 1);

        const attempt = await finish(id);

        expect(attempt).toMatchObject({ finishReason: 'manual', finishedAt: DEADLINE - 1 });
    });

    it('records a manual finish for a quiz without a deadline, however late', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
        clock.set(START + 24 * 60 * MINUTE);

        const attempt = await finish(id);

        expect(attempt).toMatchObject({ finishReason: 'manual', finishedAt: START + 24 * 60 * MINUTE });
    });

    it('rejects finishing twice as a conflict and leaves the stored result unchanged', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
        clock.set(START + MINUTE);
        await finish(id);
        const stored = storedAttempt(deps.db, id);
        clock.set(START + 2 * MINUTE);

        const failure = await failureOf(finish(id));

        expect(failure.code).toBe('conflict');
        expect(storedAttempt(deps.db, id)).toEqual(stored);
    });

    it('rejects finishing an attempt that already expired and was finalized as a conflict', async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'exam' });
        clock.set(START + 30 * MINUTE);
        await finalizeOverdueExams(deps, USER_ID);

        const failure = await failureOf(finish(id));

        expect(failure.code).toBe('conflict');
        expect(storedAttempt(deps.db, id)).toMatchObject({ finishReason: 'expired', finishedAt: DEADLINE });
    });

    it("returns not_found for another user's attempt, as for one that does not exist", async () => {
        const { id } = await startAttempt(deps, USER_ID, { mode: 'mixed' });

        const other = await failureOf(finish(id, OTHER_USER_ID));
        const missing = await failureOf(finish('no-such-attempt', OTHER_USER_ID));

        expect(other.code).toBe('not_found');
        expect({ code: other.code, message: other.message }).toEqual({ code: missing.code, message: missing.message });
        expect(storedAttempt(deps.db, id).status).toBe('in_progress');
    });

    describe('score', () => {
        it('is 60 when 6 of 10 questions were answered and all 6 are correct', async () => {
            deps = createTestQuizDeps({ catalog: catalogOf([10, 0, 0, 0]), now: clock.now });
            const { id, questions } = await startAttempt(deps, USER_ID, { mode: 'mixed', limit: 10 });
            for (const { question } of questions.slice(0, 6)) {
                await answerQuestion(deps, USER_ID, {
                    attemptId: id,
                    questionKey: question.key,
                    selectedOptionIds: correctIds(deps.catalog, question.key),
                });
            }

            const attempt = await finish(id);

            expect(attempt.result).toMatchObject({
                correctCount: 6,
                answeredCount: 6,
                totalQuestions: 10,
                scorePercent: 60,
            });
        });

        it('lists unanswered questions in the review with an empty selection, as incorrect', async () => {
            const { id, questions } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
            const [answered, unanswered] = questions.map(({ question }) => question.key);
            await answerQuestion(deps, USER_ID, {
                attemptId: id,
                questionKey: answered ?? '',
                selectedOptionIds: correctIds(deps.catalog, answered ?? ''),
            });

            const attempt = await finish(id);

            const [first, second] = attempt.result?.review ?? [];
            expect(first).toMatchObject({ questionKey: answered, isAnswered: true, isCorrect: true });
            expect(second).toMatchObject({
                questionKey: unanswered,
                topicSlug: 'development-topic',
                domainSlug: 'development',
                prompt: `Prompt of ${unanswered}`,
                isAnswered: false,
                isCorrect: false,
                selectedOptionIds: [],
                explanation: `Explanation of ${unanswered}`,
            });
            expect(second?.correctOptionIds.toSorted()).toEqual(correctIds(deps.catalog, unanswered ?? '').toSorted());
        });

        it('lists the domains of the attempt in sortOrder, with their counts and accuracy', async () => {
            deps = createTestQuizDeps({ catalog: catalogOf([1, 1, 1, 0]), now: clock.now });
            const { id, questions } = await startAttempt(deps, USER_ID, { mode: 'mixed' });
            const security = questions.find(({ question }) => question.domain.slug === 'security');
            await answerQuestion(deps, USER_ID, {
                attemptId: id,
                questionKey: security?.question.key ?? '',
                selectedOptionIds: correctIds(deps.catalog, security?.question.key ?? ''),
            });

            const attempt = await finish(id);

            expect(attempt.result?.domainBreakdown).toEqual([
                {
                    domainSlug: 'development',
                    domainTitle: 'Development',
                    totalQuestions: 1,
                    correctCount: 0,
                    accuracyPercent: 0,
                },
                {
                    domainSlug: 'security',
                    domainTitle: 'Security',
                    totalQuestions: 1,
                    correctCount: 1,
                    accuracyPercent: 100,
                },
                {
                    domainSlug: 'deployment',
                    domainTitle: 'Deployment',
                    totalQuestions: 1,
                    correctCount: 0,
                    accuracyPercent: 0,
                },
            ]);
        });
    });
});
