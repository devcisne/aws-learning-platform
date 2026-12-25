import { describe, expect, it } from 'vitest';
import { attemptQuestions, attempts } from '../db/schema';
import { buildCatalog } from '../content/catalog';
import { baseContent, single } from '../content/fixtures';
import { readAttempt } from './read';
import { startAttempt } from './start';
import {
    catalogOf,
    createTestQuizDeps,
    failureOf,
    questionKeysOf,
    seededRandom,
    START,
    storedAttempt,
    storedQuestions,
    topicOf,
    USER_ID,
} from './test-support';

const countByDomain = (keys: string[]): number[] =>
    ['development', 'security', 'deployment', 'troubleshooting'].map(
        (slug) => keys.filter((key) => key.startsWith(`${slug}-`)).length,
    );

describe('startAttempt', () => {
    describe('default question count', () => {
        it('selects up to 10 questions for mixed mode', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([20, 0, 0, 0]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed' });

            expect(attempt.questions).toHaveLength(10);
        });

        it('selects up to 10 questions for topic mode', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([20, 0, 0, 0]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'topic', topicSlug: topicOf('development') });

            expect(attempt.questions).toHaveLength(10);
        });

        it('selects up to 65 questions for exam mode', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([30, 30, 30, 30]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'exam' });

            expect(attempt.questions).toHaveLength(65);
        });

        it('uses the limit that was asked for, up to 65', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([30, 30, 30, 30]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed', limit: 3 });

            expect(attempt.questions).toHaveLength(3);
            expect(attempt.totalQuestions).toBe(3);
        });
    });

    describe('scope', () => {
        it('selects only questions of the topic for a topic quiz', async () => {
            const deps = createTestQuizDeps();

            const attempt = await startAttempt(deps, USER_ID, { mode: 'topic', topicSlug: topicOf('security') });

            expect(attempt.topicSlug).toBe(topicOf('security'));
            expect(attempt.questions.map(({ question }) => question.topic.slug)).toEqual(
                Array(10).fill(topicOf('security')) as string[],
            );
        });

        it('selects across all topics for a mixed quiz', async () => {
            const deps = createTestQuizDeps({ random: seededRandom(21) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed', limit: 40 });

            expect(attempt.topicSlug).toBeNull();
            expect(new Set(attempt.questions.map(({ question }) => question.domain.slug)).size).toBe(4);
        });
    });

    describe('exam selection', () => {
        it('picks questions per domain in proportion to weight', async () => {
            const deps = createTestQuizDeps();

            const attempt = await startAttempt(deps, USER_ID, { mode: 'exam', limit: 10 });

            expect(countByDomain(questionKeysOf(attempt))).toEqual([3, 3, 2, 2]);
        });

        it('follows the weights of the blueprint, not fixed ones', async () => {
            const reweighted = catalogOf([10, 10, 10, 10]);
            const weights = [10, 10, 10, 70];
            const deps = createTestQuizDeps({
                catalog: {
                    ...reweighted,
                    domains: reweighted.domains.map((domain, index) => ({
                        ...domain,
                        weightPercent: weights[index] ?? 0,
                    })),
                },
            });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'exam', limit: 10 });

            expect(countByDomain(questionKeysOf(attempt))).toEqual([1, 1, 1, 7]);
        });

        it('picks at random within a domain, so each question has a chance', async () => {
            const developmentQuestions = new Set<string>();
            for (let seed = 1; seed <= 40; seed += 1) {
                const deps = createTestQuizDeps({ random: seededRandom(seed) });
                const attempt = await startAttempt(deps, USER_ID, { mode: 'exam', limit: 10 });
                for (const key of questionKeysOf(attempt)) {
                    if (key.startsWith('development-')) developmentQuestions.add(key);
                }
            }

            // The domain has 10 questions and each exam takes 3: taking the first 3 every time would show only 3.
            expect(developmentQuestions.size).toBe(10);
        });

        it('tops up a domain that runs short from the other domains', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([1, 10, 10, 10]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'exam', limit: 10 });
            const keys = questionKeysOf(attempt);

            expect(keys).toHaveLength(10);
            expect(countByDomain(keys)[0]).toBe(1);
            expect(new Set(keys).size).toBe(10);
        });

        it('uses every question when the bank is smaller than the limit', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([2, 1, 1, 1]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'exam' });

            expect(attempt.questions).toHaveLength(5);
            expect(attempt.totalQuestions).toBe(5);
        });
    });

    describe('timing', () => {
        it('sets a 120-seconds-per-question limit and deadline for exam mode', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([2, 1, 1, 1]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'exam' });

            expect(attempt).toMatchObject({ timeLimitSeconds: 600, expiresAt: START + 10 * 60_000, serverTime: START });
            expect(storedAttempt(deps.db, attempt.id)).toMatchObject({
                timeLimitSeconds: 600,
                expiresAt: START + 10 * 60_000,
            });
        });

        it('gives a 65-question exam 7800 seconds, which is 130 minutes', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([30, 30, 30, 30]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'exam' });

            expect(attempt.timeLimitSeconds).toBe(7800);
            expect(attempt.expiresAt).toBe(START + 130 * 60_000);
        });

        it('leaves timing empty for non-exam modes', async () => {
            const deps = createTestQuizDeps();

            const topic = await startAttempt(deps, USER_ID, { mode: 'topic', topicSlug: topicOf('development') });
            const mixed = await startAttempt(deps, USER_ID, { mode: 'mixed' });

            for (const attempt of [topic, mixed]) {
                expect(attempt.timeLimitSeconds).toBeNull();
                expect(attempt.expiresAt).toBeNull();
                expect(attempt.serverTime).toBe(START);
            }
        });
    });

    describe('refused requests', () => {
        it('refuses a topic quiz without a topic', async () => {
            const deps = createTestQuizDeps();

            const failure = await failureOf(startAttempt(deps, USER_ID, { mode: 'topic' }));

            expect(failure.code).toBe('invalid');
        });

        it.each(['mixed', 'exam'])('refuses a topic for a %s quiz', async (mode) => {
            const deps = createTestQuizDeps();

            const failure = await failureOf(startAttempt(deps, USER_ID, { mode, topicSlug: topicOf('security') }));

            expect(failure.code).toBe('invalid');
        });

        it('refuses an unknown topic as not found', async () => {
            const deps = createTestQuizDeps();

            const failure = await failureOf(startAttempt(deps, USER_ID, { mode: 'topic', topicSlug: 'no-such-topic' }));

            expect(failure.code).toBe('not_found');
        });

        it.each([0, 66, 1.5, -3])('refuses a limit of %s', async (limit) => {
            const deps = createTestQuizDeps();

            const failure = await failureOf(startAttempt(deps, USER_ID, { mode: 'mixed', limit }));

            expect(failure.code).toBe('invalid');
        });

        it('still rejects a scope with no questions', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([0, 0, 0, 0]) });

            const failure = await failureOf(startAttempt(deps, USER_ID, { mode: 'exam' }));

            expect(failure.code).toBe('invalid');
            expect(deps.db.select().from(attempts).all()).toEqual([]);
            expect(deps.db.select().from(attemptQuestions).all()).toEqual([]);
        });

        it('rejects a topic with no questions and creates nothing', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([5, 0, 0, 0]) });

            const failure = await failureOf(
                startAttempt(deps, USER_ID, { mode: 'topic', topicSlug: topicOf('security') }),
            );

            expect(failure.code).toBe('invalid');
            expect(deps.db.select().from(attempts).all()).toEqual([]);
        });
    });

    describe('what is stored', () => {
        it('stores the attempt as in progress with its questions in the order shown', async () => {
            const deps = createTestQuizDeps();

            const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed', limit: 5 });

            expect(storedAttempt(deps.db, attempt.id)).toEqual({
                id: attempt.id,
                userId: USER_ID,
                mode: 'mixed',
                topicSlug: null,
                status: 'in_progress',
                totalQuestions: 5,
                startedAt: START,
                finishedAt: null,
                timeLimitSeconds: null,
                expiresAt: null,
                finishReason: null,
            });
            const rows = storedQuestions(deps.db, attempt.id).toSorted((left, right) => left.position - right.position);
            expect(rows.map((row) => row.position)).toEqual([0, 1, 2, 3, 4]);
            expect(rows.map((row) => row.questionKey)).toEqual(questionKeysOf(attempt));
            expect(rows.every((row) => row.selectedOptionIds === null && row.isCorrect === null)).toBe(true);
        });

        it('copies the whole question into the attempt, with the options in the order shown', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([1, 0, 0, 0]) });

            const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed' });

            const [row] = storedQuestions(deps.db, attempt.id);
            expect(row).toMatchObject({
                questionKey: 'development-0',
                topicSlug: 'development-topic',
                domainSlug: 'development',
            });
            expect(row?.snapshot).toMatchObject({
                key: 'development-0',
                prompt: 'Prompt of development-0',
                explanation: 'Explanation of development-0',
                questionType: 'single',
                difficulty: 'medium',
                tags: ['lambda'],
                topic: { slug: 'development-topic', title: 'Development topic' },
                domain: { slug: 'development', title: 'Development', sortOrder: 1 },
            });
            expect(row?.snapshot.options.filter((option) => option.isCorrect)).toHaveLength(1);
            expect(row?.snapshot.options.map((option) => option.id)).toEqual(
                attempt.questions[0]?.question.options.map((option) => option.id),
            );
        });

        it('creates the attempt and its questions together or not at all', async () => {
            // Two questions with one key cannot both join an attempt, so the second insert fails.
            const content = baseContent();
            content.questions = [single(), single({ prompt: 'A second question with the same key.' })];
            const deps = createTestQuizDeps({ catalog: buildCatalog(content) });

            await expect(startAttempt(deps, USER_ID, { mode: 'mixed' })).rejects.toThrow(/UNIQUE/);

            expect(deps.db.select().from(attempts).all()).toEqual([]);
        });
    });

    describe('option order', () => {
        it('shows the same order after a reload', async () => {
            const deps = createTestQuizDeps({ catalog: catalogOf([3, 0, 0, 0]) });
            const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed' });

            const reloaded = await readAttempt(deps, USER_ID, { attemptId: attempt.id });
            const reopened = await readAttempt(deps, USER_ID, { attemptId: attempt.id });

            expect(reloaded.questions).toEqual(attempt.questions);
            expect(reopened.questions).toEqual(attempt.questions);
        });

        it('does not always put the correct option in the same position across attempts', async () => {
            // Many attempts with the same question, from a seeded source, so the result does not change between runs.
            const deps = createTestQuizDeps({ catalog: catalogOf([1, 0, 0, 0]), random: seededRandom(99) });

            const positions = new Set<number>();
            for (let run = 0; run < 40; run += 1) {
                const attempt = await startAttempt(deps, USER_ID, { mode: 'mixed' });
                const [row] = storedQuestions(deps.db, attempt.id);
                positions.add(row?.snapshot.options.findIndex((option) => option.isCorrect) ?? -1);
            }

            expect(positions).toEqual(new Set([0, 1, 2, 3]));
        });
    });
});
