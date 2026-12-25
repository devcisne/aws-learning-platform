import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { baseContent, single } from './content/fixtures';
import type * as LoadContent from './content/load-content';
import type { ContentFileTexts } from './content/load-content';
import { openDatabase } from './db/connection';
import { migrateDatabase } from './db/migrate';

// The startup hook is src/instrumentation.ts. The content directory is replaced by files the test controls;
// everything else, from the validation rules to the migration check, is the real code that runs when the server
// starts.
let contentFiles: ContentFileTexts = {};
vi.mock('./content/load-content', async (importOriginal) => ({
    ...(await importOriginal<typeof LoadContent>()),
    readContentFiles: (): ContentFileTexts => contentFiles,
}));

const filesOf = (content = baseContent()): ContentFileTexts => ({
    'blueprint.json': JSON.stringify(content.blueprint),
    'structure.json': JSON.stringify(content.structure),
    'sources.json': JSON.stringify(content.sources),
    'sources.lock.json': JSON.stringify(content.lock),
    'questions/all.json': JSON.stringify(content.questions),
    'lessons/lambda-fundamentals/lambda-execution-model.md': '# Lambda\n',
});

const STALE = single({ sources: [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'old' }] });

describe('the startup hook', () => {
    let directory: string;
    let filename: string;
    let exit: MockInstance<typeof process.exit>;
    let info: MockInstance<typeof console.info>;
    let warn: MockInstance<typeof console.warn>;
    let error: MockInstance<typeof console.error>;

    const startServer = async (): Promise<void> => {
        // Loaded again each time, as a new server process would.
        vi.resetModules();
        const { register } = await import('../instrumentation');
        await register();
    };

    const migrateFile = (): void => {
        const db = openDatabase(filename);
        migrateDatabase(db);
        db.$client.close();
    };

    beforeEach(() => {
        directory = mkdtempSync(path.join(tmpdir(), 'startup-test-'));
        filename = path.join(directory, 'app.sqlite');
        vi.stubEnv('DATABASE_PATH', filename);
        vi.stubEnv('NEXT_RUNTIME', 'nodejs');
        vi.stubEnv('NEXT_PHASE', '');
        contentFiles = filesOf({ ...baseContent(), questions: [single()] });
        info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
            throw new Error(`exit ${String(code)}`);
        });
    });

    afterEach(async () => {
        vi.resetModules();
        (await import('./db/app-database')).closeAppDatabase();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        rmSync(directory, { recursive: true, force: true });
    });

    it('starts when the content is valid and the database is migrated', async () => {
        migrateFile();

        await startServer();

        expect(exit).not.toHaveBeenCalled();
        expect(info).toHaveBeenCalledWith('Content loaded: 1 questions.');
        expect(warn).not.toHaveBeenCalled();
    });

    it('stops with exit code 1 and lists the problems when the content is invalid', async () => {
        migrateFile();
        contentFiles = filesOf({ ...baseContent(), questions: [single({ prompt: ' ' })] });

        await expect(startServer()).rejects.toThrow('exit 1');

        expect(exit).toHaveBeenCalledWith(1);
        expect(error).toHaveBeenCalledWith(expect.stringContaining('Content is invalid (1 problem(s)); not starting.'));
        expect(error).toHaveBeenCalledWith(expect.stringContaining('lambda-provisioned-concurrency\tempty-prompt'));
    });

    it('stops with exit code 1 and says to migrate when the database is not migrated', async () => {
        await expect(startServer()).rejects.toThrow('exit 1');

        expect(exit).toHaveBeenCalledWith(1);
        expect(error).toHaveBeenCalledWith(expect.stringMatching(/pnpm db:migrate.* Not starting\./));
    });

    it('starts, and says so, when a question cites documentation that changed', async () => {
        migrateFile();
        contentFiles = filesOf({ ...baseContent(), questions: [STALE] });

        await startServer();

        expect(exit).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('1 question(s) cite documentation that changed'));
    });

    it.each([
        ['outside Node.js', { NEXT_RUNTIME: 'edge' }],
        ['while building', { NEXT_PHASE: 'phase-production-build' }],
    ])('checks nothing %s', async (_name, environment) => {
        for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
        contentFiles = {};

        await startServer();

        expect(exit).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
        expect(info).not.toHaveBeenCalled();
    });
});
