import { describe, expect, it } from 'vitest';
import type { AttemptQuestionRow } from './attempt-store';
import { buildResult } from './result';
import { scopeQuestions } from './selection';
import { buildSnapshot } from './snapshot';
import { catalogOf, correctIds, seededRandom, START, wrongIds } from './test-support';

const catalog = catalogOf([2, 2, 0, 0]);
const scopedByKey = new Map(scopeQuestions(catalog).map((scoped) => [scoped.question.key, scoped]));

type Answered = { selected: string[]; correct: boolean };

// A stored question, built from the snapshot only, as the attempt would hold it.
const rowOf = (position: number, questionKey: string, answered?: Answered): AttemptQuestionRow => {
    const scoped = scopedByKey.get(questionKey);
    if (!scoped) throw new Error(`No question ${questionKey}`);
    return {
        attemptId: 'attempt-1',
        position,
        questionKey,
        topicSlug: scoped.topic.slug,
        domainSlug: scoped.domain.slug,
        snapshot: buildSnapshot(scoped, seededRandom(position)),
        selectedOptionIds: answered?.selected ?? null,
        isCorrect: answered?.correct ?? null,
        answeredAt: answered ? START : null,
    };
};

const right = (key: string): Answered => ({ selected: correctIds(catalog, key), correct: true });
const wrong = (key: string): Answered => ({ selected: wrongIds(catalog, key, 1), correct: false });

describe('buildResult', () => {
    it('scores unanswered questions as incorrect and lists them in the review', () => {
        const result = buildResult([
            rowOf(0, 'security-0', right('security-0')),
            rowOf(1, 'development-0', wrong('development-0')),
            rowOf(2, 'security-1'),
            rowOf(3, 'development-1', right('development-1')),
        ]);

        expect(result).toMatchObject({ correctCount: 2, answeredCount: 3, totalQuestions: 4, scorePercent: 50 });
        expect(result.review.map((entry) => entry.questionKey)).toEqual([
            'security-0',
            'development-0',
            'security-1',
            'development-1',
        ]);
        expect(result.review[2]).toMatchObject({
            questionKey: 'security-1',
            domainSlug: 'security',
            isAnswered: false,
            isCorrect: false,
            selectedOptionIds: [],
            explanation: 'Explanation of security-1',
        });
        expect(result.review[2]?.correctOptionIds.toSorted()).toEqual(correctIds(catalog, 'security-1').toSorted());
        expect(result.review[1]).toMatchObject({ isAnswered: true, isCorrect: false });
    });

    it('breaks results down by domain in sortOrder, counting unanswered as incorrect', () => {
        // Security comes first in the attempt but second in the blueprint.
        const result = buildResult([
            rowOf(0, 'security-0', right('security-0')),
            rowOf(1, 'security-1'),
            rowOf(2, 'development-0', right('development-0')),
            rowOf(3, 'development-1', right('development-1')),
        ]);

        expect(result.domainBreakdown).toEqual([
            {
                domainSlug: 'development',
                domainTitle: 'Development',
                totalQuestions: 2,
                correctCount: 2,
                accuracyPercent: 100,
            },
            {
                domainSlug: 'security',
                domainTitle: 'Security',
                totalQuestions: 2,
                correctCount: 1,
                accuracyPercent: 50,
            },
        ]);
    });

    it('orders by the sortOrder in the snapshots, whatever the titles or slugs are', () => {
        const rows = [rowOf(0, 'development-0'), rowOf(1, 'security-0')];
        const [development, security] = rows;
        if (!development || !security) throw new Error('rows');
        // The same attempt, but the first domain now sorts last: only the snapshot decides.
        development.snapshot.domain.sortOrder = 9;
        development.snapshot.domain.title = 'A title that sorts first';

        const result = buildResult(rows);

        expect(result.domainBreakdown.map((domain) => domain.domainSlug)).toEqual(['security', 'development']);
    });

    it('rounds the percentages and has a score of 0 for an empty attempt', () => {
        const third = buildResult([
            rowOf(0, 'development-0', right('development-0')),
            rowOf(1, 'development-1'),
            rowOf(2, 'security-0'),
        ]);

        expect(third.scorePercent).toBe(33);
        expect(third.domainBreakdown.map((domain) => domain.accuracyPercent)).toEqual([50, 0]);
        expect(buildResult([])).toMatchObject({ scorePercent: 0, totalQuestions: 0, domainBreakdown: [] });
    });
});
