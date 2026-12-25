// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AuthDepsModule from '@/server/auth/auth-deps';
import { register } from '@/server/auth/register';
import { createTestAuthDeps, validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { cookieJar, Redirected } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

let deps: AuthDeps = createTestAuthDeps();
// Only the database is replaced: the setting is read from the real environment, as it is in production.
vi.mock('@/server/auth/auth-deps', async (importOriginal) => ({
    ...(await importOriginal<typeof AuthDepsModule>()),
    authDeps: (): AuthDeps => deps,
}));

const { default: LoginPage } = await import('./login/page');
const { default: RegisterPage } = await import('./register/page');

const markup = async (page: Promise<React.JSX.Element>): Promise<string> => renderToStaticMarkup(await page);

beforeEach(() => {
    deps = createTestAuthDeps({ allowSignup: true });
    cookieJar.reset();
});

afterEach(() => {
    vi.unstubAllEnvs();
});

describe('login page', () => {
    it('shows the form, and no link to registration while ALLOW_SIGNUP is not `true`', async () => {
        vi.stubEnv('ALLOW_SIGNUP', 'yes');

        const html = await markup(LoginPage());

        expect(html).toContain('Log in');
        expect(html).toContain('type="password"');
        expect(html).not.toContain('/auth/register');
    });

    it('shows no link to registration when the setting is missing', async () => {
        vi.stubEnv('ALLOW_SIGNUP', undefined);

        expect(await markup(LoginPage())).not.toContain('/auth/register');
    });

    it('links to registration when ALLOW_SIGNUP is `true`', async () => {
        vi.stubEnv('ALLOW_SIGNUP', 'true');

        expect(await markup(LoginPage())).toContain('href="/auth/register"');
    });

    it('sends a signed-in user to /study', async () => {
        const { session } = await register(deps, validRegistration);
        cookieJar.values.set('session', session.token);

        await expect(LoginPage()).rejects.toEqual(new Redirected('/study'));
    });

    it('does not submit by GET, which would put the password in the address', async () => {
        expect(await markup(LoginPage())).toContain('method="post"');
    });
});

describe('registration page', () => {
    it('redirects to the login page while ALLOW_SIGNUP is not `true`', async () => {
        vi.stubEnv('ALLOW_SIGNUP', 'TRUE');

        await expect(RegisterPage()).rejects.toEqual(new Redirected('/auth/login'));
    });

    it('shows the form when ALLOW_SIGNUP is `true`', async () => {
        vi.stubEnv('ALLOW_SIGNUP', 'true');

        const html = await markup(RegisterPage());

        expect(html).toContain('Create account');
        // React writes the attribute in camel case; browsers read HTML attribute names without regard to case.
        expect(html).toContain('autoComplete="new-password"');
        expect(html).toContain('autoComplete="name"');
        expect(html).toContain('method="post"');
    });

    it('sends a signed-in user to /study, whatever the setting', async () => {
        vi.stubEnv('ALLOW_SIGNUP', 'false');
        const { session } = await register(deps, validRegistration);
        cookieJar.values.set('session', session.token);

        await expect(RegisterPage()).rejects.toEqual(new Redirected('/study'));
    });
});
