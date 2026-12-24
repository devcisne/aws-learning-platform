import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AppDatabaseModule from './app-database';
import { openDatabase } from './connection';
import { migrateDatabase } from './migrate';
import { users } from './schema';

// The database lives in a global slot, so it outlives the module reset and is closed explicitly after each test.
const loadModule = async (): Promise<typeof AppDatabaseModule> => {
    vi.resetModules();
    return import('./app-database');
};

const migrateFile = (filename: string): void => {
    const db = openDatabase(filename);
    migrateDatabase(db);
    db.$client.close();
};

describe('app database', () => {
    let directory: string;
    let filename: string;

    beforeEach(() => {
        directory = mkdtempSync(path.join(tmpdir(), 'db-test-'));
        filename = path.join(directory, 'app.sqlite');
        vi.stubEnv('DATABASE_PATH', filename);
    });

    afterEach(async () => {
        (await loadModule()).closeAppDatabase();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        rmSync(directory, { recursive: true, force: true });
    });

    describe('getAppDatabase', () => {
        it('does not open the file on import, and reuses one instance afterwards', async () => {
            const { getAppDatabase } = await loadModule();
            expect(existsSync(filename)).toBe(false);
            migrateFile(filename);

            const db = getAppDatabase();

            expect(getAppDatabase()).toBe(db);
        });

        it('shares the connection with a separately loaded copy of the module, as instrumentation.ts is', async () => {
            migrateFile(filename);
            const first = (await loadModule()).getAppDatabase();

            const second = (await loadModule()).getAppDatabase();

            expect(second).toBe(first);
        });

        it('refuses a missing file without creating one, then works once it is migrated, without a restart', async () => {
            const { getAppDatabase } = await loadModule();

            expect(() => getAppDatabase()).toThrow(/pnpm db:migrate/);
            expect(existsSync(filename)).toBe(false);

            migrateFile(filename);
            expect(getAppDatabase().select().from(users).all()).toEqual([]);
        });

        it('refuses an existing file that is not migrated', async () => {
            writeFileSync(filename, '');
            const { getAppDatabase } = await loadModule();

            expect(() => getAppDatabase()).toThrow(/0 of \d+ migrations applied.*pnpm db:migrate/);
        });

        it('uses DATABASE_PATH, so the app and `pnpm db:migrate` read the same file', async () => {
            migrateFile(filename);
            const { getAppDatabase } = await loadModule();

            expect(getAppDatabase().$client.name).toBe(filename);
        });
    });

    describe('initializeAppDatabase', () => {
        const stubExit = () =>
            vi.spyOn(process, 'exit').mockImplementation((code) => {
                throw new Error(`exit ${String(code)}`);
            });

        it('exits with the migration message when the database is not migrated', async () => {
            const exit = stubExit();
            const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
            const { initializeAppDatabase } = await loadModule();

            expect(() => initializeAppDatabase()).toThrow('exit 1');

            expect(exit).toHaveBeenCalledWith(1);
            expect(error).toHaveBeenCalledWith(expect.stringContaining('pnpm db:migrate'));
            expect(existsSync(filename)).toBe(false);
        });

        it('opens the connection that requests reuse when the database is migrated', async () => {
            const exit = stubExit();
            migrateFile(filename);
            const { initializeAppDatabase, getAppDatabase } = await loadModule();

            initializeAppDatabase();

            expect(exit).not.toHaveBeenCalled();
            expect(getAppDatabase().$client.open).toBe(true);
        });

        it('does not hide other errors', async () => {
            const exit = stubExit();
            vi.stubEnv('DATABASE_PATH', directory);
            const { initializeAppDatabase } = await loadModule();

            expect(() => initializeAppDatabase()).toThrow();
            expect(exit).not.toHaveBeenCalled();
        });
    });
});
