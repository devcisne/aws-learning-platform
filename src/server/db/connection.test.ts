import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './connection';

describe('openDatabase', () => {
    it('enables foreign keys', () => {
        const db = openDatabase(':memory:');

        expect(db.$client.pragma('foreign_keys', { simple: true })).toBe(1);
    });

    it('gives each in-memory database its own data', () => {
        const first = openDatabase(':memory:');
        const second = openDatabase(':memory:');

        first.$client.exec('CREATE TABLE only_in_first (id INTEGER)');

        const tableNames = (db: typeof first): unknown[] =>
            db.$client.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
        expect(tableNames(first)).toHaveLength(1);
        expect(tableNames(second)).toHaveLength(0);
    });

    it('creates a missing parent directory and uses WAL for file databases', () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'db-test-'));
        try {
            const db = openDatabase(path.join(directory, 'nested', 'app.sqlite'));

            expect(db.$client.pragma('journal_mode', { simple: true })).toBe('wal');
            db.$client.close();
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });
});

describe('getAppDatabase', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetModules();
    });

    it('does not open the file on import, and reuses one instance afterwards', async () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'db-test-'));
        const filename = path.join(directory, 'app.sqlite');
        vi.stubEnv('DATABASE_PATH', filename);
        try {
            const { getAppDatabase } = await import('./app-database');
            expect(existsSync(filename)).toBe(false);

            const db = getAppDatabase();
            expect(existsSync(filename)).toBe(true);
            expect(getAppDatabase()).toBe(db);
            db.$client.close();
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });
});
