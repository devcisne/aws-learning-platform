import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { globalSlot } from '../global-slot';
import type { Catalog } from './catalog';
import { getCatalog, initializeCatalog, loadCatalog } from './current-catalog';
import { baseContent, single } from './fixtures';
import type * as LoadContent from './load-content';
import { readContentFiles as readFromDisk, type ContentFileTexts } from './load-content';

// The files come from the test, not from the content directory.
vi.mock('./load-content', async (importOriginal) => ({
    ...(await importOriginal<typeof LoadContent>()),
    readContentFiles: vi.fn(),
}));
const readContentFiles = vi.mocked(readFromDisk);
const catalogSlot = globalSlot<Catalog>('aws-learning-platform.catalog');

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
        expect(loaded.ok && loaded.catalog.questions.map((question) => question.key)).toEqual([stale.key]);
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
    beforeEach(() => {
        catalogSlot.set(undefined);
        readContentFiles.mockReset().mockReturnValue(filesOf({ ...baseContent(), questions: [single()] }));
        vi.spyOn(console, 'info').mockImplementation(() => undefined);
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads the content at startup, and serves requests that catalog without loading again', () => {
        initializeCatalog();
        expect(readContentFiles).toHaveBeenCalledTimes(1);

        const catalog = getCatalog();

        expect(catalog.questions).toHaveLength(1);
        expect(getCatalog()).toBe(catalog);
        expect(readContentFiles).toHaveBeenCalledTimes(1);
    });

    it('loads the content on the first request when the startup hook did not run', () => {
        const catalog = getCatalog();

        expect(catalog.questions).toHaveLength(1);
        expect(getCatalog()).toBe(catalog);
        expect(readContentFiles).toHaveBeenCalledTimes(1);
    });

    it('refuses to start on invalid content', () => {
        // `process.exit` does not return, so the stand-in throws to stop the code after it too.
        const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
            throw new Error('exit');
        });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        readContentFiles.mockReturnValue(filesOf({ ...baseContent(), questions: [single({ prompt: ' ' })] }));

        expect(() => initializeCatalog()).toThrow('exit');

        expect(exit).toHaveBeenCalledWith(1);
    });
});
