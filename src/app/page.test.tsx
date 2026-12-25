import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestAuthDeps } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { cookieJar, Redirected } from '@/test/next-mocks';
import { signIn as signInTo } from '@/test/sign-in';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

let auth: AuthDeps = createTestAuthDeps();
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));

const { default: Home } = await import('./page');

beforeEach(() => {
    auth = createTestAuthDeps();
    cookieJar.reset();
});

describe('the home page', () => {
    it('sends a signed-in visitor to the study overview', async () => {
        await signInTo(auth);

        await expect(Home()).rejects.toEqual(new Redirected('/study'));
    });

    it('sends a visitor without a session to the login page', async () => {
        await expect(Home()).rejects.toEqual(new Redirected('/auth/login'));
    });
});
