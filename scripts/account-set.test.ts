import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { login } from '@/server/auth/login';
import { register } from '@/server/auth/register';
import { resolveSession } from '@/server/auth/session';
import { sessions, users } from '@/server/db/schema';
import { openDatabase } from '@/server/db/connection';
import { migrateDatabase } from '@/server/db/migrate';
import { BCRYPT_COST } from '@/server/auth/password';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';

// These run the real script in a child process, the way `pnpm account:set` does, against a temporary database.
const root = process.cwd();
const tsx = path.join(root, 'node_modules', '.bin', 'tsx');

describe('pnpm account:set', () => {
    let directory: string;
    let databaseFile: string;

    // The script hashes with the production cost, so the database is opened with the same one to log in afterwards.
    const productionDeps = (db: AuthDeps['db']): AuthDeps =>
        createTestAuthDeps({ db, bcryptCost: BCRYPT_COST, now: Date.now, allowSignup: false });

    const runScript = (args: string[], stdin: string): { status: number | null; output: string } => {
        const result = spawnSync(tsx, ['--conditions=react-server', 'scripts/account-set.ts', ...args], {
            cwd: root,
            input: stdin,
            encoding: 'utf8',
            // Registration stays closed: the command must not need it.
            env: { ...process.env, DATABASE_PATH: databaseFile, ALLOW_SIGNUP: 'false' },
        });
        return { status: result.status, output: result.stdout + result.stderr };
    };

    const migrated = (): AuthDeps['db'] => {
        const db = openDatabase(databaseFile);
        migrateDatabase(db);
        return db;
    };

    beforeEach(() => {
        directory = mkdtempSync(path.join(tmpdir(), 'account-set-'));
        databaseFile = path.join(directory, 'app.sqlite');
    });

    afterEach(() => {
        rmSync(directory, { recursive: true, force: true });
    });

    it('creates an account from piped input while registration is closed', () => {
        const db = migrated();

        const { status, output } = runScript(
            ['Ada@Example.com'],
            'Ada Lovelace\ncorrect horse battery\ncorrect horse battery\n',
        );

        expect({ status, output }).toMatchObject({ status: 0, output: expect.stringContaining('Created') as string });
        expect(output).not.toContain('correct horse');
        return expect(
            login(productionDeps(db), { email: 'ada@example.com', password: 'correct horse battery' }),
        ).resolves.toMatchObject({ user: { name: 'Ada Lovelace' } });
    }, 30_000);

    it('replaces the password of an existing account and ends its sessions', async () => {
        const db = migrated();
        const deps = productionDeps(db);
        const { session } = await register(
            { ...deps, allowSignup: true },
            { email: 'ada@example.com', name: 'Ada Lovelace', password: 'the old password' },
        );

        // No name is asked for an existing account, so the first line is the password.
        const { status, output } = runScript(['ada@example.com'], 'a brand new password\na brand new password\n');

        expect(status).toBe(0);
        expect(output).toContain('ended 1 session');
        expect(await resolveSession(deps, session.token)).toBeNull();
        await expect(login(deps, { email: 'ada@example.com', password: 'the old password' })).rejects.toMatchObject({
            code: 'invalid_credentials',
        });
        await expect(
            login(deps, { email: 'ada@example.com', password: 'a brand new password' }),
        ).resolves.toBeDefined();
        expect(await db.select().from(sessions)).toHaveLength(1);
    }, 30_000);

    it('changes nothing when the two passwords differ', async () => {
        const db = migrated();

        const { status, output } = runScript(['ada@example.com'], 'Ada Lovelace\none password\nanother password\n');

        expect(status).toBe(1);
        expect(output).toContain('do not match');
        expect(await db.select().from(users)).toHaveLength(0);
    }, 30_000);

    it('refuses an extra argument, so a password cannot be passed that way, and never prints it', async () => {
        const db = migrated();

        const { status, output } = runScript(['ada@example.com', 'hunter2-hunter2'], 'Ada Lovelace\nx\nx\n');

        expect(status).not.toBe(0);
        expect(output).toContain('Usage: pnpm account:set <email>');
        expect(output).not.toContain('hunter2');
        expect(await db.select().from(users)).toHaveLength(0);
    }, 30_000);

    it('does not print an argument that is not an email, since it may be a password', () => {
        migrated();

        const { status, output } = runScript(['hunter2-hunter2'], '');

        expect(status).not.toBe(0);
        expect(output).not.toContain('hunter2');
    }, 30_000);

    it('gives the same clear message as the app when the database is not migrated, and creates no file', () => {
        const { status, output } = runScript(['ada@example.com'], 'Ada Lovelace\nx\nx\n');

        expect(status).toBe(1);
        expect(output).toContain('Run `pnpm db:migrate`');
        expect(existsSync(databaseFile)).toBe(false);
    }, 30_000);
});
