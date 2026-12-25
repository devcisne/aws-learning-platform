import { describe, expect, it } from 'vitest';
import { describeErrors, loadCatalog } from '../content/current-catalog';
import { readContentFiles } from '../content/load-content';
import { DomainError } from '../errors';
import { answerQuestion } from './answer';
import { finishAttempt } from './finish';
import { startAttempt } from './start';
import { createTestQuizDeps, seededRandom, storedQuestions, USER_ID } from './test-support';

// The committed content, loaded the way the server loads it at startup. Nothing here depends on how many questions
// or topics there are, so it keeps passing as content is added.
const loaded = loadCatalog(readContentFiles());
if (!loaded.ok) throw new Error(`The committed content is invalid:\n${describeErrors(loaded.errors)}`);
const { catalog } = loaded;

const topics = catalog.domains.flatMap((domain) => domain.topics);

describe('quizzes on the committed content', () => {
    it('lets an exam be answered correctly from its own stored copies, finished with 100 percent, and broken down in blueprint order', async () => {
        const deps = createTestQuizDeps({ catalog, random: seededRandom(2026) });
        const attempt = await startAttempt(deps, USER_ID, { mode: 'exam' });
        expect(attempt.questions.length).toBeGreaterThan(0);

        // The right answers come from the attempt's snapshots, not from the catalog.
        for (const row of storedQuestions(deps.db, attempt.id)) {
            await answerQuestion(deps, USER_ID, {
                attemptId: attempt.id,
                questionKey: row.questionKey,
                selectedOptionIds: row.snapshot.options.filter((option) => option.isCorrect).map((option) => option.id),
            });
        }
        const finished = await finishAttempt(deps, USER_ID, { attemptId: attempt.id });

        expect(finished.result).toMatchObject({
            scorePercent: 100,
            correctCount: attempt.questions.length,
            answeredCount: attempt.questions.length,
            totalQuestions: attempt.questions.length,
        });
        const shownDomains = new Set(attempt.questions.map(({ question }) => question.domain.slug));
        expect(finished.result?.domainBreakdown.map((domain) => domain.domainSlug)).toEqual(
            catalog.domains.map((domain) => domain.slug).filter((slug) => shownDomains.has(slug)),
        );
        expect(finished.result?.domainBreakdown.every((domain) => domain.accuracyPercent === 100)).toBe(true);
    });

    it.each(topics.map((topic) => [topic.slug, topic] as const))(
        'starts a topic quiz for %s, or refuses it clearly when the topic has no questions',
        async (_slug, topic) => {
            const deps = createTestQuizDeps({ catalog, random: seededRandom(7) });
            const hasQuestions = catalog.questions.some((question) => question.topicSlug === topic.slug);

            const outcome = await startAttempt(deps, USER_ID, { mode: 'topic', topicSlug: topic.slug }).then(
                (attempt) => ({ attempt }),
                (error: unknown) => ({ error }),
            );

            if (hasQuestions) {
                if (!('attempt' in outcome)) throw new Error(`The topic quiz was refused: ${String(outcome.error)}`);
                expect(outcome.attempt.questions.length).toBeGreaterThan(0);
                expect(outcome.attempt.questions.every(({ question }) => question.topic.slug === topic.slug)).toBe(
                    true,
                );
            } else {
                if (!('error' in outcome)) throw new Error('A topic without questions started a quiz.');
                expect(outcome.error).toBeInstanceOf(DomainError);
                expect(outcome.error).toMatchObject({
                    code: 'invalid',
                    message: 'There are no questions for this quiz yet.',
                });
            }
        },
    );
});
