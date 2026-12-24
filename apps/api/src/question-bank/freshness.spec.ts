import { describe, expect, it } from 'vitest';
import { findStaleQuestions } from './freshness';
import { QuestionCitation, QuestionSeed, SourcesLock } from './types';

const lock: SourcesLock = {
    'lambda-runtime': {
        url: 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md',
        fetchedAt: '2026-11-12T00:00:00.000Z',
        etag: null,
        lastModified: null,
        sections: { 'cold-starts-pc': 'hash-pc', 'static-initialization': 'hash-init' },
    },
};

const question = (key: string, sources: QuestionCitation[]): QuestionSeed => ({
    key,
    topicSlug: 'lambda-fundamentals',
    taskStatement: '1.2',
    questionType: 'single',
    difficulty: 'easy',
    prompt: 'Prompt',
    explanation: 'Explanation',
    tags: ['lambda'],
    options: [],
    sources,
});

describe('findStaleQuestions', () => {
    it('reports nothing when every cited hash matches the lock', () => {
        const questions = [question('current', [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' }])];

        expect(findStaleQuestions(questions, lock)).toEqual([]);
    });

    it('reports a citation whose section hash changed', () => {
        const questions = [question('stale', [
            { sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' },
            { sourceId: 'lambda-runtime', anchor: 'static-initialization', sha256: 'old-hash' },
        ])];

        expect(findStaleQuestions(questions, lock)).toEqual([
            { key: 'stale', sourceId: 'lambda-runtime', anchor: 'static-initialization', reason: 'changed' },
        ]);
    });

    it('reports a citation whose section or source no longer exists', () => {
        const questions = [question('gone', [
            { sourceId: 'lambda-runtime', anchor: 'removed-section', sha256: 'x' },
            { sourceId: 'unknown-source', anchor: 'intro', sha256: 'y' },
        ])];

        expect(findStaleQuestions(questions, lock).map((stale) => [stale.anchor, stale.reason])).toEqual([
            ['removed-section', 'removed'],
            ['intro', 'removed'],
        ]);
    });
});
