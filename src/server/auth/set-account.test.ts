import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { sessions, users } from '../db/schema';
import { login } from './login';
import { register } from './register';
import { resolveSession } from './session';
import { accountExists, setAccountPassword } from './set-account';
import { createTestAuthDeps, DAY_MS, failureOf, START, validRegistration } from './test-support';

// The command must work while registration is closed, which is the default of the test dependencies.
const closed = (): ReturnType<typeof createTestAuthDeps> => createTestAuthDeps({ allowSignup: false });

const withAccount = async (): Promise<ReturnType<typeof createTestAuthDeps>> => {
    const deps = createTestAuthDeps({ allowSignup: true });
    await register(deps, validRegistration);
    return { ...deps, allowSignup: false };
};

describe('setAccountPassword', () => {
    describe('for an email without an account', () => {
        it('creates the account, which can log in while registration is closed', async () => {
            const deps = closed();

            const outcome = await setAccountPassword(deps, {
                email: ' Ada@Example.com',
                name: ' Ada Lovelace ',
                password: 'correct horse battery',
            });

            expect(outcome).toEqual({
                kind: 'created',
                user: { id: expect.any(String) as string, email: 'ada@example.com', name: 'Ada Lovelace' },
            });
            const { user } = await login(deps, { email: 'ada@example.com', password: 'correct horse battery' });
            expect(user).toEqual(outcome.user);
        });

        it('needs a valid name and creates nothing without one', async () => {
            const deps = closed();

            const missing = await failureOf(
                setAccountPassword(deps, { email: 'ada@example.com', password: 'correct horse battery' }),
            );
            const short = await failureOf(
                setAccountPassword(deps, { email: 'ada@example.com', name: 'A', password: 'correct horse battery' }),
            );

            expect([missing.code, short.code]).toEqual(['invalid', 'invalid']);
            expect(missing.message.toLowerCase()).toContain('name');
            expect(await deps.db.select().from(users)).toHaveLength(0);
        });
    });

    describe('for an existing account', () => {
        it('replaces the password: the old one stops working and the new one works', async () => {
            const deps = await withAccount();

            const outcome = await setAccountPassword(deps, {
                email: 'ADA@example.com',
                password: 'a brand new password',
            });

            expect(outcome.kind).toBe('password_reset');
            await expect(
                login(deps, { email: 'ada@example.com', password: validRegistration.password }),
            ).rejects.toMatchObject({ code: 'invalid_credentials' });
            await expect(
                login(deps, { email: 'ada@example.com', password: 'a brand new password' }),
            ).resolves.toBeDefined();
            expect(await deps.db.select().from(users)).toHaveLength(1);
        });

        it('keeps the name and ignores a name that is given', async () => {
            const deps = await withAccount();

            await setAccountPassword(deps, {
                email: 'ada@example.com',
                name: 'Someone Else',
                password: 'a brand new password',
            });

            const [stored] = await deps.db.select().from(users);
            expect(stored?.name).toBe('Ada Lovelace');
        });

        it('ends all of that user’s sessions, expired ones included, and nobody else’s', async () => {
            const deps = await withAccount();
            const first = await login(deps, { email: 'ada@example.com', password: validRegistration.password });
            const second = await login(deps, { email: 'ada@example.com', password: validRegistration.password });
            const { session: other } = await register(
                { ...deps, allowSignup: true },
                { email: 'grace@example.com', name: 'Grace Hopper', password: 'another password' },
            );

            const outcome = await setAccountPassword(deps, {
                email: 'ada@example.com',
                password: 'a brand new password',
            });

            expect(outcome).toMatchObject({ kind: 'password_reset', sessionsEnded: 3 });
            expect(await resolveSession(deps, first.session.token)).toBeNull();
            expect(await resolveSession(deps, second.session.token)).toBeNull();
            expect(await resolveSession(deps, other.token)).not.toBeNull();
            const remaining = await deps.db.select().from(sessions);
            expect(remaining).toHaveLength(1);
        });

        it('changes nothing if the sessions cannot be ended: password and sessions are one transaction', async () => {
            const deps = await withAccount();
            const { session } = await login(deps, { email: 'ada@example.com', password: validRegistration.password });
            const [before] = await deps.db.select().from(users);
            deps.db.$client.exec(`
                CREATE TRIGGER refuse_session_delete BEFORE DELETE ON sessions
                BEGIN SELECT RAISE(ABORT, 'cannot delete sessions'); END`);

            await expect(
                setAccountPassword(deps, { email: 'ada@example.com', password: 'a brand new password' }),
            ).rejects.toThrow('cannot delete sessions');

            const [after] = await deps.db.select().from(users).where(eq(users.email, 'ada@example.com'));
            expect(after?.passwordHash).toBe(before?.passwordHash);
            expect(await resolveSession({ ...deps, now: () => START + DAY_MS }, session.token)).not.toBeNull();
        });
    });

    it.each([
        ['a malformed email', { email: 'nope', password: 'correct horse battery' }],
        ['a password under 8 characters', { email: 'ada@example.com', password: 'short' }],
        ['a password over 72 bytes', { email: 'ada@example.com', password: 'a'.repeat(73) }],
    ])('rejects %s without changing the account', async (_label, input) => {
        const deps = await withAccount();
        const [before] = await deps.db.select().from(users);

        const error = await failureOf(setAccountPassword(deps, { ...input, name: 'Ada Lovelace' }));

        expect(error.code).toBe('invalid');
        expect(await deps.db.select().from(users)).toEqual([before]);
    });
});

describe('accountExists', () => {
    it('finds an account by its normalized email', async () => {
        const deps = await withAccount();

        expect(await accountExists(deps.db, ' ADA@example.com ')).toBe(true);
        expect(await accountExists(deps.db, 'nobody@example.com')).toBe(false);
    });
});
