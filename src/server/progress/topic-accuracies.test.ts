import { beforeEach, describe, expect, it } from 'vitest';
import { answerQuestion } from '../quiz/answer';
import { startAttempt } from '../quiz/start';
import {
    catalogOf,
    createTestQuizDeps,
    fakeClock,
    MINUTE,
    OTHER_USER_ID,
    START,
    topicOf,
    USER_ID,
    wrongIds,
} from '../quiz/test-support';
import type { QuizDeps } from '../quiz/types';
import { playAttempt, withoutTopic, type Play } from './test-support';
import { topicAccuracies } from './topic-accuracies';

describe('topicAccuracies', () => {
    const clock = fakeClock(START);
    let deps: QuizDeps;

    const accuracies = async (userId = USER_ID, using: QuizDeps = deps): Promise<Record<string, number>> =>
        Object.fromEntries(await topicAccuracies(using, userId));
    const play = (what?: Play, userId = USER_ID): Promise<string> => playAttempt(deps, userId, what);

    beforeEach(() => {
        clock.set(START);
        deps = createTestQuizDeps({ catalog: catalogOf([10, 10, 10, 10]), now: clock.now });
    });

    it('has no entry for a user without answers', async () => {
        expect(await accuracies()).toEqual({});
    });

    it('rounds correct over answered to a whole percent, per topic', async () => {
        // 5 of 8 is 62.5, which rounds to 63.
        await play({ domain: 'development', correct: 5, wrong: 3 });
        await play({ domain: 'security', wrong: 2 });

        expect(await accuracies()).toEqual({ [topicOf('development')]: 63, [topicOf('security')]: 0 });
    });

    it('adds up the answers of several attempts', async () => {
        await play({ domain: 'development', correct: 1, wrong: 1 });
        await play({ domain: 'development', correct: 3 });

        expect(await accuracies()).toEqual({ [topicOf('development')]: 80 });
    });

    it('counts attempts of every mode', async () => {
        // Only the development domain has questions, so every question of the mixed quiz is in its topic.
        deps = createTestQuizDeps({ catalog: catalogOf([10, 0, 0, 0]), now: clock.now });
        await play({ domain: 'development', correct: 1 });
        await play({ mode: 'mixed', wrong: 1, questions: 1 });

        expect(await accuracies()).toEqual({ [topicOf('development')]: 50 });
    });

    it('does not count questions left unanswered', async () => {
        await play({ domain: 'development', correct: 1, questions: 4 });

        expect(await accuracies()).toEqual({ [topicOf('development')]: 100 });
    });

    it('ignores an attempt that is still in progress', async () => {
        const { id, questions } = await startAttempt(deps, USER_ID, {
            mode: 'topic',
            topicSlug: topicOf('security'),
            limit: 2,
        });
        const [first] = questions;
        if (!first) throw new Error('The attempt has no question.');
        await answerQuestion(deps, USER_ID, {
            attemptId: id,
            questionKey: first.question.key,
            selectedOptionIds: wrongIds(
                deps.catalog,
                first.question.key,
                first.question.questionType === 'multi' ? 2 : 1,
            ),
        });

        expect(await accuracies()).toEqual({});
    });

    it('counts an exam abandoned past its deadline', async () => {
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
        expect(await accuracies()).toEqual({});

        clock.set(START + 2 * 60 * MINUTE);

        expect(await accuracies()).toEqual({ [topicOf('development')]: 0 });
    });

    it('leaves out a topic that is no longer in the catalog', async () => {
        await play({ domain: 'development', correct: 2 });
        await play({ domain: 'security', correct: 2 });

        const trimmed = { ...deps, catalog: withoutTopic(deps.catalog, topicOf('security')) };

        expect(await accuracies(USER_ID, trimmed)).toEqual({ [topicOf('development')]: 100 });
    });

    it("leaves out another user's answers, and shows them only to that user", async () => {
        await play({ domain: 'development', correct: 2 });
        await play({ domain: 'security', wrong: 4 }, OTHER_USER_ID);

        expect(await accuracies()).toEqual({ [topicOf('development')]: 100 });
        expect(await accuracies(OTHER_USER_ID)).toEqual({ [topicOf('security')]: 0 });
    });
});
