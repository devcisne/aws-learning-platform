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
} from '../quiz/test-support';
import type { QuizDeps } from '../quiz/types';
import { InvalidFilterError } from './filters';
import { getProgress } from './progress';
import { DAY, playAttempt, statementsOf, withDomainTitle, withoutDomain, type Play } from './test-support';

const aMessage: unknown = expect.any(String);

describe('getProgress', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;

    const progress = (input?: unknown, userId = USER_ID, using: QuizDeps = deps) => getProgress(using, userId, input);
    const play = (what?: Play, userId = USER_ID) => playAttempt(deps, userId, what);
    // Plays an attempt that ends at `time`.
    const playAt = (time: number, what: Play = { correct: 1 }, userId = USER_ID): Promise<string> => {
        clock.set(time);
        return play(what, userId);
    };

    beforeEach(() => {
        clock.set(START);
        deps = createTestQuizDeps({ catalog: catalogOf([10, 10, 10, 10]), now: clock.now });
    });

    it('counts an abandoned exam as completed once its deadline has passed', async () => {
        const { id, questions } = await startAttempt(deps, USER_ID, { mode: 'exam', limit: 2 });
        const [first] = questions;
        if (!first) throw new Error('The exam has no questions.');
        await answerQuestion(deps, USER_ID, {
            attemptId: id,
            questionKey: first.question.key,
            selectedOptionIds: correctIds(deps.catalog, first.question.key),
        });

        expect((await progress()).summary.attemptsCompleted).toBe(0);

        // An exam of two questions lasts 240 seconds.
        clock.set(START + 2 * 60 * MINUTE);
        const afterDeadline = await progress();

        expect(afterDeadline.summary).toMatchObject({ attemptsCompleted: 1, questionsAnswered: 1, correctAnswers: 1 });
        expect(afterDeadline.recentAttempts[0]).toMatchObject({
            attemptId: id,
            mode: 'exam',
            finishedAt: START + 4 * MINUTE,
        });
    });

    describe('for a user with completed attempts', () => {
        it('summarises their answers, their recent attempts and their accuracy by domain', async () => {
            const security = await playAt(START + MINUTE, { domain: 'security', correct: 2, wrong: 1 });
            const development = await playAt(START + 2 * MINUTE, { domain: 'development', correct: 3, wrong: 1 });

            expect(await progress()).toEqual({
                summary: { attemptsCompleted: 2, questionsAnswered: 7, correctAnswers: 5, accuracyPercent: 71 },
                recentAttempts: [
                    {
                        attemptId: development,
                        mode: 'topic',
                        totalQuestions: 4,
                        correctCount: 3,
                        scorePercent: 75,
                        finishedAt: START + 2 * MINUTE,
                    },
                    {
                        attemptId: security,
                        mode: 'topic',
                        totalQuestions: 3,
                        correctCount: 2,
                        scorePercent: 67,
                        finishedAt: START + MINUTE,
                    },
                ],
                // The blueprint's order, not the order they were played in.
                domainPerformance: [
                    {
                        domainSlug: 'development',
                        domainTitle: 'Development',
                        answeredCount: 4,
                        correctCount: 3,
                        accuracyPercent: 75,
                    },
                    {
                        domainSlug: 'security',
                        domainTitle: 'Security',
                        answeredCount: 3,
                        correctCount: 2,
                        accuracyPercent: 67,
                    },
                ],
            });
        });

        it('scores an attempt against all its questions but counts only answered ones in the accuracy', async () => {
            await play({ correct: 2, wrong: 1, questions: 5 });

            const result = await progress();

            expect(result.recentAttempts[0]).toMatchObject({ totalQuestions: 5, correctCount: 2, scorePercent: 40 });
            expect(result.summary).toMatchObject({ questionsAnswered: 3, correctAnswers: 2, accuracyPercent: 67 });
            expect(result.domainPerformance).toMatchObject([{ answeredCount: 3, correctCount: 2 }]);
        });

        it('counts an attempt in which nothing was answered, without any accuracy', async () => {
            const id = await play({ questions: 3 });

            expect(await progress()).toMatchObject({
                summary: { attemptsCompleted: 1, questionsAnswered: 0, correctAnswers: 0, accuracyPercent: 0 },
                recentAttempts: [{ attemptId: id, correctCount: 0, scorePercent: 0 }],
                domainPerformance: [],
            });
        });

        it('leaves out an attempt that is still in progress', async () => {
            const { id, questions } = await startAttempt(deps, USER_ID, { mode: 'mixed', limit: 2 });
            const [first] = questions;
            if (!first) throw new Error('The quiz has no questions.');
            await answerQuestion(deps, USER_ID, {
                attemptId: id,
                questionKey: first.question.key,
                selectedOptionIds: correctIds(deps.catalog, first.question.key),
            });

            expect((await progress()).summary).toMatchObject({ attemptsCompleted: 0, questionsAnswered: 0 });
        });

        it("never includes another user's attempts", async () => {
            await play({ correct: 1 });
            await play({ domain: 'security', correct: 2, wrong: 2 }, OTHER_USER_ID);

            const mine = await progress();
            const theirs = await progress({}, OTHER_USER_ID);

            expect(mine.summary).toMatchObject({ attemptsCompleted: 1, questionsAnswered: 1 });
            expect(mine.domainPerformance.map(({ domainSlug }) => domainSlug)).toEqual(['development']);
            expect(theirs.summary).toMatchObject({ attemptsCompleted: 1, questionsAnswered: 4, correctAnswers: 2 });
        });
    });

    it('is empty, not an error, for a user who has not completed anything', async () => {
        expect(await progress()).toEqual({
            summary: { attemptsCompleted: 0, questionsAnswered: 0, correctAnswers: 0, accuracyPercent: 0 },
            recentAttempts: [],
            domainPerformance: [],
        });
    });

    describe('recent attempts', () => {
        it('are the newest ten by default, newest first', async () => {
            const ids: string[] = [];
            for (let minute = 0; minute < 12; minute += 1) ids.push(await playAt(START + minute * MINUTE));

            const result = await progress();

            expect(result.recentAttempts.map(({ attemptId }) => attemptId)).toEqual(ids.slice(2).toReversed());
            expect(result.summary.attemptsCompleted).toBe(12);
        });

        it('are as many as asked for, and the totals still cover every attempt', async () => {
            for (let minute = 0; minute < 4; minute += 1) await playAt(START + minute * MINUTE);

            const result = await progress({ recentLimit: '2' });

            expect(result.recentAttempts).toHaveLength(2);
            expect(result.summary).toMatchObject({ attemptsCompleted: 4, questionsAnswered: 4 });
        });
    });

    describe('filtered by mode', () => {
        it('counts only attempts of that mode, in every figure', async () => {
            await play({ mode: 'topic', correct: 1 });
            const mixed = await play({ mode: 'mixed', correct: 2, wrong: 1 });

            const result = await progress({ mode: 'mixed' });

            expect(result.summary).toMatchObject({ attemptsCompleted: 1, questionsAnswered: 3, correctAnswers: 2 });
            expect(result.recentAttempts.map(({ attemptId }) => attemptId)).toEqual([mixed]);
            expect(result.domainPerformance.reduce((total, { answeredCount }) => total + answeredCount, 0)).toBe(3);
        });
    });

    describe('filtered by the day the attempt finished, in UTC', () => {
        const LAST_DAY = Date.UTC(2026, 11, 24);
        const finishedAt = {
            lastMillisecondBefore: LAST_DAY - 1,
            firstMillisecondOfDay: LAST_DAY,
            afternoon: LAST_DAY + 15 * 60 * MINUTE,
            lastMillisecondOfDay: LAST_DAY + DAY - 1,
            firstMillisecondAfter: LAST_DAY + DAY,
        };
        let attempts: Record<keyof typeof finishedAt, string>;

        beforeEach(async () => {
            attempts = {
                lastMillisecondBefore: await playAt(finishedAt.lastMillisecondBefore),
                firstMillisecondOfDay: await playAt(finishedAt.firstMillisecondOfDay),
                afternoon: await playAt(finishedAt.afternoon),
                lastMillisecondOfDay: await playAt(finishedAt.lastMillisecondOfDay),
                firstMillisecondAfter: await playAt(finishedAt.firstMillisecondAfter),
            };
        });

        const idsFor = async (filters: Record<string, string>): Promise<string[]> =>
            (await progress({ recentLimit: 50, ...filters })).recentAttempts
                .map(({ attemptId }) => attemptId)
                .toSorted();

        const expectedIds = (...names: (keyof typeof finishedAt)[]): string[] =>
            names.map((name) => attempts[name]).toSorted();

        it('includes an attempt finished on the last day of the range', async () => {
            // 15:00 UTC on `to`, as in the spec.
            expect(await idsFor({ from: '2026-12-24', to: '2026-12-24' })).toEqual(
                expect.arrayContaining(expectedIds('afternoon')),
            );
        });

        it('includes both days in full, from their first millisecond to their last', async () => {
            expect(await idsFor({ from: '2026-12-24', to: '2026-12-24' })).toEqual(
                expectedIds('firstMillisecondOfDay', 'afternoon', 'lastMillisecondOfDay'),
            );
        });

        it('leaves out what finished before the start or after the end of the range', async () => {
            expect(await idsFor({ from: '2026-12-24' })).toEqual(
                expectedIds('firstMillisecondOfDay', 'afternoon', 'lastMillisecondOfDay', 'firstMillisecondAfter'),
            );
            expect(await idsFor({ to: '2026-12-24' })).toEqual(
                expectedIds('lastMillisecondBefore', 'firstMillisecondOfDay', 'afternoon', 'lastMillisecondOfDay'),
            );
        });

        it('covers several days', async () => {
            expect(await idsFor({ from: '2026-12-23', to: '2026-12-25' })).toEqual(
                expectedIds(
                    'lastMillisecondBefore',
                    'firstMillisecondOfDay',
                    'afternoon',
                    'lastMillisecondOfDay',
                    'firstMillisecondAfter',
                ),
            );
        });

        it('filters the totals and the domains, not only the list', async () => {
            const result = await progress({ from: '2026-12-24', to: '2026-12-24' });

            expect(result.summary).toMatchObject({ attemptsCompleted: 3, questionsAnswered: 3 });
        });

        it('is empty, not an error, when nothing finished in the range', async () => {
            expect(await progress({ from: '2027-01-01', to: '2027-01-02' })).toMatchObject({
                summary: { attemptsCompleted: 0 },
                recentAttempts: [],
            });
        });
    });

    describe('with an invalid filter', () => {
        beforeEach(async () => {
            await play({ correct: 1 });
        });

        it.each([
            ['mode', { mode: 'daily' }],
            ['from', { from: '2026-02-30' }],
            ['to', { to: '24-12-2026' }],
            ['recentLimit', { recentLimit: '51' }],
            ['to', { from: '2026-12-25', to: '2026-12-24' }],
        ])('refuses and names %s, instead of returning unfiltered results', async (name, filters) => {
            const failure = await progress(filters).then(
                () => undefined,
                (error: unknown) => error,
            );

            expect(failure).toBeInstanceOf(InvalidFilterError);
            expect(failure).toMatchObject({ code: 'invalid', fields: { [name]: aMessage } });
        });
    });

    describe('when the content has changed since the attempt', () => {
        it('keeps a domain that left the catalog, with the title its attempts were taken under, after the rest', async () => {
            await playAt(START + MINUTE, { domain: 'security', correct: 1, wrong: 1 });
            await playAt(START + 2 * MINUTE, { domain: 'development', correct: 1 });
            const trimmed = { ...deps, catalog: withoutDomain(deps.catalog, 'security') };

            const result = await progress({}, USER_ID, trimmed);

            expect(result.summary).toMatchObject({ attemptsCompleted: 2, questionsAnswered: 3, correctAnswers: 2 });
            expect(result.domainPerformance).toMatchObject([
                { domainSlug: 'development', domainTitle: 'Development' },
                { domainSlug: 'security', domainTitle: 'Security', answeredCount: 2, correctCount: 1 },
            ]);
        });

        it('takes the title of a removed domain from its latest attempt', async () => {
            await playAt(START + MINUTE, { domain: 'security', correct: 1 });
            const renamed = { ...deps, catalog: withDomainTitle(deps.catalog, 'security', 'Security and identity') };
            clock.set(START + 2 * MINUTE);
            await playAttempt(renamed, USER_ID, { domain: 'security', correct: 1 });
            const trimmed = { ...deps, catalog: withoutDomain(deps.catalog, 'security') };

            const result = await progress({}, USER_ID, trimmed);

            expect(result.domainPerformance).toMatchObject([
                { domainSlug: 'security', domainTitle: 'Security and identity', answeredCount: 2 },
            ]);
        });

        it('lists a domain under the title the catalog has now', async () => {
            await playAt(START + MINUTE, { domain: 'security', correct: 1 });
            const renamed = { ...deps, catalog: withDomainTitle(deps.catalog, 'security', 'Security and identity') };

            const result = await progress({}, USER_ID, renamed);

            expect(result.domainPerformance).toMatchObject([{ domainTitle: 'Security and identity' }]);
        });
    });

    describe('reads', () => {
        it('use the same statements however many attempts there are', async () => {
            await play({ correct: 2, wrong: 1 });
            const forOne = await statementsOf(deps.db, () => progress());
            for (let attempt = 0; attempt < 11; attempt += 1) await play({ domain: 'security', correct: 2, wrong: 1 });

            const forTwelve = await statementsOf(deps.db, () => progress());

            expect(forTwelve).toEqual(forOne);
        });

        it('leave the snapshots alone while every domain is still in the catalog', async () => {
            await play({ correct: 1 });

            const statements = await statementsOf(deps.db, () => progress());

            expect(statements.filter((sql) => sql.includes('snapshot'))).toEqual([]);
        });

        it('read the snapshots once, for the title of the removed domains only', async () => {
            await playAt(START + MINUTE, { domain: 'security', correct: 1 });
            await playAt(START + 2 * MINUTE, { domain: 'deployment', correct: 1 });
            const trimmed = { ...deps, catalog: withoutDomain(withoutDomain(deps.catalog, 'security'), 'deployment') };

            const statements = await statementsOf(deps.db, () => progress({}, USER_ID, trimmed));

            expect(statements.filter((sql) => sql.includes('snapshot'))).toHaveLength(1);
        });
    });
});
