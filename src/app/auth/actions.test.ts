// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { register as registerDomain } from '@/server/auth/register';
import { endSession } from '@/server/auth/session';
import { createTestAuthDeps, storedAccounts, validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { cookieJar, Redirected } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

// Replaced before each test. The mock reads it only when `authDeps` is called.
let deps: AuthDeps = createTestAuthDeps();
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => deps }));

const { logIn, logOut, register } = await import('./actions');

const credentials = { email: 'ada@example.com', password: validRegistration.password };

// An account that exists but is signed out. Registration stays closed unless a test opens it.
const withAccount = async (): Promise<void> => {
    const { session } = await registerDomain({ ...deps, allowSignup: true }, validRegistration);
    await endSession(deps, session.token);
};

beforeEach(() => {
    deps = createTestAuthDeps();
    cookieJar.reset();
});

describe('logIn', () => {
    it('sets the session cookie and ends on /study', async () => {
        await withAccount();

        await expect(logIn(credentials)).rejects.toEqual(new Redirected('/study'));

        const { sessionExpiries } = await storedAccounts(deps);
        expect(sessionExpiries).toHaveLength(1);
        expect(cookieJar.set).toHaveBeenCalledTimes(1);
        const [name, token, options] = cookieJar.set.mock.calls[0] ?? [];
        expect(name).toBe('session');
        expect(token).toEqual(expect.any(String));
        expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', expires: new Date(sessionExpiries[0] ?? 0) });
    });

    it('answers with the same failure for an unknown email and a wrong password, without cookie or redirect', async () => {
        await withAccount();

        const unknown = await logIn({ email: 'nobody@example.com', password: credentials.password });
        const wrong = await logIn({ email: credentials.email, password: 'wrong password' });

        expect(unknown).toEqual({ ok: false, code: 'invalid_credentials', message: expect.any(String) as string });
        expect(wrong).toEqual(unknown);
        expect(cookieJar.set).not.toHaveBeenCalled();
        expect((await storedAccounts(deps)).sessionExpiries).toHaveLength(0);
    });

    it('answers invalid input with a message instead of throwing', async () => {
        const result = await logIn({ email: 'not-an-email', password: 'x' });

        expect(result).toMatchObject({ ok: false, code: 'invalid' });
        expect(cookieJar.set).not.toHaveBeenCalled();
    });

    it('does not turn an unexpected error into an answer', async () => {
        await withAccount();
        deps.db.$client.close();

        await expect(logIn(credentials)).rejects.toThrow('not open');
        expect(cookieJar.set).not.toHaveBeenCalled();
    });
});

describe('register', () => {
    it('refuses while registration is closed, even when called directly, and creates nothing', async () => {
        const result = await register(validRegistration);

        expect(result).toMatchObject({ ok: false, code: 'signup_disabled' });
        expect((await storedAccounts(deps)).users).toBe(0);
        expect(cookieJar.set).not.toHaveBeenCalled();
    });

    describe('when registration is open', () => {
        beforeEach(() => {
            deps = { ...deps, allowSignup: true };
        });

        it('creates the account, sets the cookie and ends on /study', async () => {
            await expect(register(validRegistration)).rejects.toEqual(new Redirected('/study'));

            expect((await storedAccounts(deps)).users).toBe(1);
            expect(cookieJar.set).toHaveBeenCalledTimes(1);
        });

        it('answers a duplicate email with a conflict and no cookie', async () => {
            await registerDomain(deps, validRegistration);

            const result = await register({ ...validRegistration, name: 'Someone Else' });

            expect(result).toMatchObject({ ok: false, code: 'conflict' });
            expect(cookieJar.set).not.toHaveBeenCalled();
        });

        it('answers an invalid field with a message naming it', async () => {
            const result = await register({ ...validRegistration, password: 'short' });

            expect(result).toMatchObject({
                ok: false,
                code: 'invalid',
                message: expect.stringContaining('Password') as string,
            });
        });
    });
});

describe('logOut', () => {
    it('deletes the session on the server, clears the cookie and ends on /auth/login', async () => {
        const { session } = await registerDomain({ ...deps, allowSignup: true }, validRegistration);
        cookieJar.values.set('session', session.token);

        await expect(logOut()).rejects.toEqual(new Redirected('/auth/login'));

        expect((await storedAccounts(deps)).sessionExpiries).toHaveLength(0);
        expect(cookieJar.delete).toHaveBeenCalledWith('session');
    });

    it('does the same when the browser has no cookie', async () => {
        await expect(logOut()).rejects.toEqual(new Redirected('/auth/login'));

        expect(cookieJar.delete).toHaveBeenCalledWith('session');
    });

    it('does the same when the session is already gone, and leaves other sessions alone', async () => {
        await registerDomain({ ...deps, allowSignup: true }, validRegistration);
        cookieJar.values.set('session', 'a-token-that-matches-nothing');

        await expect(logOut()).rejects.toEqual(new Redirected('/auth/login'));

        expect(cookieJar.delete).toHaveBeenCalledWith('session');
        expect((await storedAccounts(deps)).sessionExpiries).toHaveLength(1);
    });
});
