import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessions, users } from '../db/schema';
import { login } from './login';
import * as password from './password';
import { register } from './register';
import { resolveSession } from './session';
import { setAccountPassword } from './set-account';
import { createTestAuthDeps, DAY_MS, failureOf, START, validRegistration } from './test-support';

const withAccount = async (): Promise<ReturnType<typeof createTestAuthDeps>> => {
    const deps = createTestAuthDeps({ allowSignup: true });
    await register(deps, validRegistration);
    // Registration is not what is under test, and a user only logs in later.
    return { ...deps, allowSignup: false, now: () => START + DAY_MS };
};

const credentials = { email: 'ada@example.com', password: validRegistration.password };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('login', () => {
    it('creates a session lasting 30 days from the login for correct credentials, even while registration is closed', async () => {
        const deps = await withAccount();

        const { user, session } = await login(deps, { email: ' ADA@example.com', password: credentials.password });

        expect(user).toEqual({ id: expect.any(String) as string, email: 'ada@example.com', name: 'Ada Lovelace' });
        expect(Object.keys(user).sort()).toEqual(['email', 'id', 'name']);
        expect(session.expiresAt).toBe(START + DAY_MS + 30 * DAY_MS);
        expect(await resolveSession(deps, session.token)).toEqual(user);
    });

    it('gives an unknown email and a wrong password the same error', async () => {
        const deps = await withAccount();

        const unknown = await failureOf(login(deps, { email: 'nobody@example.com', password: credentials.password }));
        const wrong = await failureOf(login(deps, { email: credentials.email, password: 'wrong password' }));

        expect(unknown.code).toBe('invalid_credentials');
        expect({ code: wrong.code, message: wrong.message }).toEqual({ code: unknown.code, message: unknown.message });
    });

    it('creates no session when the credentials are wrong', async () => {
        const deps = await withAccount();
        const before = (await deps.db.select().from(sessions)).length;

        await failureOf(login(deps, { email: credentials.email, password: 'wrong password' }));

        expect(await deps.db.select().from(sessions)).toHaveLength(before);
    });

    it('does one bcrypt comparison either way: an unknown email is checked against the dummy hash', async () => {
        const deps = await withAccount();
        const [stored] = await deps.db.select().from(users);
        const compare = vi.spyOn(password, 'verifyPassword');

        await failureOf(login(deps, { email: 'nobody@example.com', password: credentials.password }));
        await failureOf(login(deps, { email: credentials.email, password: 'wrong password' }));

        expect(compare.mock.calls.map(([, hash]) => hash)).toEqual([
            password.DUMMY_PASSWORD_HASH,
            stored?.passwordHash,
        ]);
    });

    it('creates no session if the password was replaced after it was verified', async () => {
        const deps = await withAccount();
        const verify = password.verifyPassword;
        // Another process (`pnpm account:set`) replaces the password right after the old one was accepted.
        vi.spyOn(password, 'verifyPassword').mockImplementation(async (plain, hash) => {
            const accepted = await verify(plain, hash);
            await setAccountPassword(deps, { email: credentials.email, password: 'a brand new password' });
            return accepted;
        });

        const error = await failureOf(login(deps, credentials));

        expect(error.code).toBe('invalid_credentials');
        expect(await deps.db.select().from(sessions)).toHaveLength(0);
    });

    it('creates no session if the account was deleted after the password was verified', async () => {
        const deps = await withAccount();
        const verify = password.verifyPassword;
        vi.spyOn(password, 'verifyPassword').mockImplementation(async (plain, hash) => {
            const accepted = await verify(plain, hash);
            await deps.db.delete(users);
            return accepted;
        });

        const error = await failureOf(login(deps, credentials));

        expect(error.code).toBe('invalid_credentials');
        expect(await deps.db.select().from(sessions)).toHaveLength(0);
    });

    it('refuses a payload that does not validate before looking anything up', async () => {
        const deps = await withAccount();
        const compare = vi.spyOn(password, 'verifyPassword');

        const error = await failureOf(login(deps, { email: 'not-an-email', password: credentials.password }));

        expect(error.code).toBe('invalid');
        expect(compare).not.toHaveBeenCalled();
    });

    it('refuses a password bcrypt would truncate instead of matching its first 72 bytes', async () => {
        const deps = createTestAuthDeps({ allowSignup: true });
        await register(deps, { ...validRegistration, password: 'a'.repeat(72) });

        const error = await failureOf(login(deps, { email: credentials.email, password: 'a'.repeat(80) }));

        expect(error.code).toBe('invalid');
    });

    it('deletes that user’s expired sessions and keeps their valid ones and other users’ sessions', async () => {
        const first = createTestAuthDeps({ allowSignup: true });
        const { session: expiredSession } = await register(first, validRegistration);
        const { session: otherUsersExpired } = await register(first, {
            email: 'grace@example.com',
            name: 'Grace Hopper',
            password: 'another password',
        });
        const soon = { ...first, allowSignup: false, now: () => START + 20 * DAY_MS };
        const { session: validSession } = await login(soon, credentials);
        const afterFirstExpiry = { ...soon, now: () => START + 31 * DAY_MS };

        await login(afterFirstExpiry, credentials);

        // The expired one is gone, the one from day 20 is still valid, the new one was added, Grace's remains.
        expect(await first.db.select().from(sessions)).toHaveLength(3);
        expect(await resolveSession(afterFirstExpiry, validSession.token)).not.toBeNull();
        expect(await resolveSession({ ...first, now: () => START + 1 }, expiredSession.token)).toBeNull();
        expect(await resolveSession({ ...first, now: () => START + 1 }, otherUsersExpired.token)).not.toBeNull();
    });
});
