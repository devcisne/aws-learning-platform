import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCatalog, initializeCatalog, loadCatalog } from './current-catalog';
import { baseContent, single } from './fixtures';
import type { ContentFileTexts } from './load-content';

const filesOf = (content = baseContent()): ContentFileTexts => ({
    'blueprint.json': JSON.stringify(content.blueprint),
    'structure.json': JSON.stringify(content.structure),
    'sources.json': JSON.stringify(content.sources),
    'sources.lock.json': JSON.stringify(content.lock),
    'questions/all.json': JSON.stringify(content.questions),
    'lessons/lambda-fundamentals/lambda-execution-model.md': '# Lambda\n',
});

describe('loadCatalog', () => {
    it('builds a catalog and reports no stale question when citations match', () => {
        const loaded = loadCatalog(filesOf({ ...baseContent(), questions: [single()] }));

        expect(loaded.ok && [loaded.catalog.questions.length, loaded.stale]).toEqual([1, []]);
    });

    it('still loads a stale question, and reports it', () => {
        const stale = single({ sources: [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'old' }] });

        const loaded = loadCatalog(filesOf({ ...baseContent(), questions: [stale] }));

        expect(loaded.ok && loaded.stale.map((citation) => citation.key)).toEqual([stale.key]);
        expect(loaded.ok && loaded.catalog.questionByKey(stale.key)).toBeTruthy();
    });

    it('returns every problem instead of a catalog when content is invalid', () => {
        const broken = [single({ prompt: ' ' }), single({ key: 'other', tags: [] })];

        const loaded = loadCatalog(filesOf({ ...baseContent(), questions: broken }));

        expect(!loaded.ok && loaded.errors.map((error) => [error.subject, error.rule])).toEqual([
            ['lambda-provisioned-concurrency', 'empty-prompt'],
            ['other', 'empty-tags'],
        ]);
    });
});

describe('initializeCatalog and getCatalog', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('serves requests the catalog loaded at startup, without loading again', () => {
        vi.spyOn(console, 'info').mockImplementation(() => undefined);
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);

        initializeCatalog();

        expect(getCatalog()).toBe(getCatalog());
    });
});
