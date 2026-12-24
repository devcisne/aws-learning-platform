import { describe, expect, it } from 'vitest';
import { baseContent, single } from './fixtures';
import { findStaleQuestions } from './freshness';
import type { QuestionCitation } from './schemas';

const { lock } = baseContent();

const question = (key: string, sources: QuestionCitation[]) => single({ key, sources });

describe('findStaleQuestions', () => {
    it('reports nothing when every cited hash matches the lock', () => {
        const questions = [
            question('current', [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' }]),
        ];

        expect(findStaleQuestions(questions, lock)).toEqual([]);
    });

    it('reports a citation whose section hash changed', () => {
        const questions = [
            question('stale', [
                { sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' },
                { sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'old-hash' },
            ]),
        ];

        expect(findStaleQuestions(questions, lock)).toEqual([
            { key: 'stale', sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', reason: 'changed' },
        ]);
    });

    it('reports a citation whose section or source no longer exists', () => {
        const questions = [
            question('gone', [
                { sourceId: 'lambda-runtime', anchor: 'removed-section', sha256: 'x' },
                { sourceId: 'unknown-source', anchor: 'intro', sha256: 'y' },
            ]),
        ];

        expect(findStaleQuestions(questions, lock).map((stale) => [stale.anchor, stale.reason])).toEqual([
            ['removed-section', 'removed'],
            ['intro', 'removed'],
        ]);
    });
});
