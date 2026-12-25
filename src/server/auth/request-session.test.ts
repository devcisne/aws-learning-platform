import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from './register';
import { createTestAuthDeps, START, validRegistration } from './test-support';
import type { AuthDeps } from './types';
import { cookieJar as jar } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

// Replaced before each test. The mock below reads it only when `authDeps` is called, after it is assigned.
let deps: AuthDeps = createTestAuthDeps();

vi.mock('./auth-deps', () => ({
    authDeps: (): AuthDeps => deps,
}));

const {
    clearSessionCookie,
    getCurrentUser,
    redirectIfSignedIn,
    requireUser,
    requireUserForAction,
    setSessionCookie,
    SESSION_COOKIE,
} = await import('./request-session');

const signedInUser = async (): Promise<{ token: string; expiresAt: number }> => {
    const { session } = await register(deps, validRegistration);
    jar.values.set(SESSION_COOKIE, session.token);
    return session;
};

beforeEach(() => {
    deps = createTestAuthDeps({ allowSignup: true });
    jar.reset();
});

afterEach(() => {
    vi.unstubAllEnvs();
});

describe('session cookie', () => {
    it('is HttpOnly, SameSite=Lax, for the whole site and expires with the session', async () => {
        await setSessionCookie({ token: 'the-token', expiresAt: START + 1000 });

        expect(jar.set).toHaveBeenCalledWith(SESSION_COOKIE, 'the-token', {
            httpOnly: true,
            sameSite: 'lax',
            path: '/',
            secure: false,
            expires: new Date(START + 1000),
        });
    });

    it('is Secure in production only', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        await setSessionCookie({ token: 't', expiresAt: START });
        vi.stubEnv('NODE_ENV', 'development');
        await setSessionCookie({ token: 't', expiresAt: START });

        expect(jar.set.mock.calls.map(([, , options]) => options.secure)).toEqual([true, false]);
    });

    it('is removed on logout', async () => {
        await clearSessionCookie();

        expect(jar.delete).toHaveBeenCalledWith(SESSION_COOKIE);
    });
});

describe('getCurrentUser', () => {
    it('returns the user of a valid session', async () => {
        await signedInUser();

        expect(await getCurrentUser()).toEqual({
            id: expect.any(String) as string,
            email: 'ada@example.com',
            name: 'Ada Lovelace',
        });
    });

    it.each([
        ['has no cookie', (): void => undefined],
        ['holds a token that matches no session', (): void => void jar.values.set(SESSION_COOKIE, 'unknown-token')],
    ])('is null when the browser %s', async (_label, arrange) => {
        await signedInUser();
        jar.values.clear();
        arrange();

        expect(await getCurrentUser()).toBeNull();
    });

    it('is null once the session has expired', async () => {
        const { expiresAt } = await signedInUser();
        deps = { ...deps, now: () => expiresAt };

        expect(await getCurrentUser()).toBeNull();
    });
});

describe('requireUser', () => {
    it('returns the user when signed in', async () => {
        await signedInUser();

        await expect(requireUser()).resolves.toMatchObject({ email: 'ada@example.com' });
    });

    it('redirects a visitor without a valid session to the login page', async () => {
        await expect(requireUser()).rejects.toMatchObject({ path: '/auth/login' });

        jar.values.set(SESSION_COOKIE, 'unknown-token');
        await expect(requireUser()).rejects.toMatchObject({ path: '/auth/login' });
    });
});

describe('redirectIfSignedIn', () => {
    it('sends a signed-in user to the study page', async () => {
        await signedInUser();

        await expect(redirectIfSignedIn()).rejects.toMatchObject({ path: '/study' });
    });

    it('lets a visitor without a valid session through', async () => {
        await expect(redirectIfSignedIn()).resolves.toBeUndefined();

        jar.values.set(SESSION_COOKIE, 'unknown-token');
        await expect(redirectIfSignedIn()).resolves.toBeUndefined();
    });
});

describe('requireUserForAction', () => {
    it('returns the user when signed in', async () => {
        await signedInUser();

        const result = await requireUserForAction();

        expect(result).toMatchObject({ ok: true, data: { email: 'ada@example.com' } });
    });

    it('returns a signed-out result, without redirecting, when there is no valid session', async () => {
        const result = await requireUserForAction();

        expect(result).toEqual({ ok: false, code: 'signed_out', message: expect.any(String) as string });
    });
});
