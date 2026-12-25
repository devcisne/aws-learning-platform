import { beforeEach, describe, expect, it } from 'vitest';
import { answerQuestion } from '../quiz/answer';
import { startAttempt } from '../quiz/start';
import {
    catalogOf,
    correctIds,
    createTestQuizDeps,
    fakeClock,
    MINUTE,
    OTHER_USER_ID,
    START,
    USER_ID,
    wrongIds,
} from '../quiz/test-support';
import type { QuizDeps } from '../quiz/types';
import { InvalidFilterError } from './filters';
import { getRecommendations } from './recommendations';
import { DAY, playAttempt, statementsOf, withoutDomain, withoutTopic, type Play } from './test-support';
import type { Recommendations } from './types';

const aMessage: unknown = expect.any(String);

describe('getRecommendations', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;

    const recommend = (input?: unknown, userId = USER_ID, using: QuizDeps = deps): Promise<Recommendations> =>
        getRecommendations(using, userId, input);
    const play = (what?: Play, userId = USER_ID): Promise<string> => playAttempt(deps, userId, what);
    const topicsOf = (result: Recommendations): string[] => result.recommendations.map(({ topicSlug }) => topicSlug);

    beforeEach(() => {
        clock.set(START);
        deps = createTestQuizDeps({ catalog: catalogOf([10, 10, 10, 10]), now: clock.now });
    });

    it('includes answers from an abandoned exam once its deadline has passed', async () => {
        // Only the development domain has questions, so the exam draws every question from one topic.
        deps = createTestQuizDeps({ catalog: catalogOf([10, 0, 0, 0]), now: clock.now });
        const { id, questions } = await startAttempt(deps, USER_ID, { mode: 'exam', limit: 3 });
        for (const { question } of questions) {
            await answerQuestion(deps, USER_ID, {
                attemptId: id,
                questionKey: question.key,
                selectedOptionIds: wrongIds(deps.catalog, question.key, question.questionType === 'multi' ? 2 : 1),
            });
        }

        expect((await recommend()).recommendations).toHaveLength(0);

        // An exam of three questions lasts 360 seconds.
        clock.set(START + 2 * 60 * MINUTE);
        const afterDeadline = await recommend();

        expect(afterDeadline.recommendations).toHaveLength(1);
        expect(afterDeadline.recommendations[0]).toMatchObject({
            topicSlug: 'development-topic',
            stats: { answeredCount: 3, correctCount: 0, accuracyPercent: 0 },
        });
    });

    describe('for a topic the user answered in', () => {
        it('explains the recommendation and says how to review and retry the topic', async () => {
            await play({ domain: 'security', correct: 1, wrong: 3 });
            clock.set(START + 6 * DAY + 3 * 60 * MINUTE);

            const result = await recommend();

            expect(result.recommendations).toEqual([
                {
                    topicSlug: 'security-topic',
                    topicTitle: 'Security topic',
                    domainSlug: 'security',
                    domainTitle: 'Security',
                    // 75% weakness * 0.6 + 20 * 0.25 + 14 * 0.15
                    priorityScore: 52,
                    confidence: 'low',
                    rationale: '25% accuracy over 4 questions; last attempted 6 days ago.',
                    stats: {
                        answeredCount: 4,
                        correctCount: 1,
                        accuracyPercent: 25,
                        lastAnsweredAt: START,
                        daysSinceLastAttempt: 6,
                    },
                    actions: {
                        reviewTopicHref: '/study/topic/security-topic',
                        retryQuizHref: '/quiz/start?mode=topic&topic=security-topic',
                    },
                },
            ]);
        });

        it('counts whole days since the last answer, and takes the last answer over all attempts', async () => {
            await play({ correct: 2 });
            clock.set(START + 2 * DAY);
            await play({ correct: 1 });
            clock.set(START + 5 * DAY + 23 * 60 * MINUTE);

            const [recommendation] = (await recommend()).recommendations;

            expect(recommendation?.stats).toMatchObject({
                answeredCount: 3,
                lastAnsweredAt: START + 2 * DAY,
                daysSinceLastAttempt: 3,
            });
        });

        it('does not count a clock that went backwards as a negative number of days', async () => {
            clock.set(START + DAY);
            await play({ correct: 3 });
            clock.set(START);

            const [recommendation] = (await recommend()).recommendations;

            expect(recommendation?.stats.daysSinceLastAttempt).toBe(0);
        });
    });

    describe('ordering', () => {
        it('puts the weaker topic first when volume and recency are the same', async () => {
            await play({ domain: 'development', correct: 4 });
            await play({ domain: 'security', correct: 1, wrong: 3 });
            await play({ domain: 'deployment', correct: 2, wrong: 2 });

            expect(topicsOf(await recommend())).toEqual(['security-topic', 'deployment-topic', 'development-topic']);
        });

        it('puts the topic with more answers first when the priority is equal', async () => {
            await play({ domain: 'development', wrong: 3 });
            await play({ domain: 'security', wrong: 5 });

            const result = await recommend();

            expect(result.recommendations.map(({ priorityScore }) => priorityScore)).toEqual([68, 68]);
            expect(topicsOf(result)).toEqual(['security-topic', 'development-topic']);
        });

        it('puts the title first in the alphabet first when priority and answers are equal', async () => {
            await play({ domain: 'troubleshooting', wrong: 3 });
            await play({ domain: 'security', wrong: 3 });
            await play({ domain: 'deployment', wrong: 3 });

            expect(topicsOf(await recommend())).toEqual([
                'deployment-topic',
                'security-topic',
                'troubleshooting-topic',
            ]);
        });

        it('ranks a topic practised yesterday above an equally weak one left alone for a month', async () => {
            await play({ domain: 'security', wrong: 3 });
            clock.set(START + 30 * DAY);
            await play({ domain: 'development', wrong: 3 });
            clock.set(START + 31 * DAY);

            expect(topicsOf(await recommend())).toEqual(['development-topic', 'security-topic']);
        });
    });

    describe('what is left out', () => {
        it('leaves out topics with fewer answers than `minAnswered`, and says how many were considered', async () => {
            await play({ domain: 'development', wrong: 3 });
            await play({ domain: 'security', wrong: 2 });

            const byDefault = await recommend();
            const lenient = await recommend({ minAnswered: 2 });

            expect(topicsOf(byDefault)).toEqual(['development-topic']);
            expect(byDefault.summary).toEqual({
                consideredTopics: 2,
                returnedTopics: 1,
                filtering: { mode: undefined, minAnswered: 3, limit: 5 },
            });
            expect(topicsOf(lenient)).toEqual(['development-topic', 'security-topic']);
        });

        it('returns at most `limit` topics, the best ones', async () => {
            await play({ domain: 'development', correct: 3 });
            await play({ domain: 'security', wrong: 3 });
            await play({ domain: 'deployment', correct: 1, wrong: 2 });

            const result = await recommend({ limit: 2 });

            expect(topicsOf(result)).toEqual(['security-topic', 'deployment-topic']);
            expect(result.summary).toMatchObject({ consideredTopics: 3, returnedTopics: 2 });
            expect(result.summary.filtering).toMatchObject({ limit: 2 });
        });

        it('is empty, not an error, while no topic has enough answers', async () => {
            expect(await recommend()).toMatchObject({
                recommendations: [],
                summary: { consideredTopics: 0, returnedTopics: 0 },
            });

            await play({ wrong: 2 });

            expect(await recommend()).toMatchObject({
                recommendations: [],
                summary: { consideredTopics: 1, returnedTopics: 0 },
            });
        });

        it('ignores questions that were not answered and attempts that are not finished', async () => {
            await play({ correct: 1, wrong: 1, questions: 6 });
            const { id, questions } = await startAttempt(deps, USER_ID, {
                mode: 'topic',
                topicSlug: 'development-topic',
            });
            for (const { question } of questions.slice(0, 5)) {
                await answerQuestion(deps, USER_ID, {
                    attemptId: id,
                    questionKey: question.key,
                    selectedOptionIds: correctIds(deps.catalog, question.key),
                });
            }

            expect(await recommend({ minAnswered: 1 })).toMatchObject({
                recommendations: [{ stats: { answeredCount: 2, correctCount: 1 } }],
            });
        });

        it("leaves out another user's answers, and shows them only to that user", async () => {
            await play({ domain: 'development', wrong: 3 });
            await play({ domain: 'security', wrong: 4 }, OTHER_USER_ID);

            expect(topicsOf(await recommend())).toEqual(['development-topic']);
            expect(topicsOf(await recommend({}, OTHER_USER_ID))).toEqual(['security-topic']);
        });
    });

    describe('filtered by mode', () => {
        it('counts only attempts of that mode', async () => {
            // Only the development domain has questions, so mixed and topic attempts land in the same topic.
            deps = createTestQuizDeps({ catalog: catalogOf([10, 0, 0, 0]), now: clock.now });
            await play({ mode: 'topic', wrong: 3 });
            await play({ mode: 'mixed', correct: 4 });

            expect((await recommend()).recommendations[0]?.stats).toMatchObject({ answeredCount: 7, correctCount: 4 });
            const mixed = await recommend({ mode: 'mixed' });
            expect(mixed.recommendations[0]?.stats).toMatchObject({ answeredCount: 4, correctCount: 4 });
            expect(mixed.summary.filtering.mode).toBe('mixed');
            expect((await recommend({ mode: 'exam' })).recommendations).toEqual([]);
        });
    });

    describe('when the content has changed since the attempt', () => {
        beforeEach(async () => {
            await play({ domain: 'development', wrong: 3 });
            await play({ domain: 'security', wrong: 3 });
        });

        it('does not recommend a topic that was removed, and does not consider it', async () => {
            const trimmed = { ...deps, catalog: withoutTopic(deps.catalog, 'security-topic') };

            const result = await recommend({}, USER_ID, trimmed);

            expect(topicsOf(result)).toEqual(['development-topic']);
            expect(result.summary).toMatchObject({ consideredTopics: 1, returnedTopics: 1 });
        });

        it('does not recommend the topics of a removed domain', async () => {
            const trimmed = { ...deps, catalog: withoutDomain(deps.catalog, 'security') };

            expect(topicsOf(await recommend({}, USER_ID, trimmed))).toEqual(['development-topic']);
        });
    });

    it('stamps the recommendations with the time they were made', async () => {
        clock.set(START + 5 * MINUTE);

        expect((await recommend()).generatedAt).toBe(START + 5 * MINUTE);
    });

    describe('with an invalid option', () => {
        it.each([
            ['limit', { limit: 0 }],
            ['limit', { limit: 21 }],
            ['minAnswered', { minAnswered: 0 }],
            ['minAnswered', { minAnswered: 101 }],
            ['mode', { mode: 'daily' }],
        ])('refuses and names %s: %j', async (name, input) => {
            const failure = await recommend(input).then(
                () => undefined,
                (error: unknown) => error,
            );

            expect(failure).toBeInstanceOf(InvalidFilterError);
            expect(failure).toMatchObject({ code: 'invalid', fields: { [name]: aMessage } });
        });
    });

    describe('reads', () => {
        it('use the same statements however many attempts there are, and leave the snapshots alone', async () => {
            await play({ correct: 2, wrong: 1 });
            const forOne = await statementsOf(deps.db, () => recommend());
            for (let attempt = 0; attempt < 11; attempt += 1) await play({ domain: 'security', correct: 2, wrong: 1 });

            const forTwelve = await statementsOf(deps.db, () => recommend());

            expect(forTwelve).toEqual(forOne);
            expect(forTwelve.filter((sql) => sql.includes('snapshot'))).toEqual([]);
        });
    });
});
