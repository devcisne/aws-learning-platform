import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ActionResult } from '../action-result';
import { authDeps } from './auth-deps';
import { LOGIN_PATH, STUDY_PATH } from './paths';
import { resolveSession } from './session';
import type { AuthSession, AuthUser } from './types';

export { LOGIN_PATH, STUDY_PATH };

// The session as seen from one request, and the only module that touches the session cookie. The rules about
// sessions are in ./session, which does not know about Next.js.
export const SESSION_COOKIE = 'session';

// Setting and clearing the cookie only works inside a Server Action or route handler.
export const setSessionCookie = async ({ token, expiresAt }: AuthSession): Promise<void> => {
    (await cookies()).set(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
        // The cookie and the session end at the same moment.
        expires: new Date(expiresAt),
    });
};

export const clearSessionCookie = async (): Promise<void> => {
    (await cookies()).delete(SESSION_COOKIE);
};

export const readSessionToken = async (): Promise<string | undefined> => (await cookies()).get(SESSION_COOKIE)?.value;

export const getCurrentUser = async (): Promise<AuthUser | null> => {
    const token = await readSessionToken();
    return token === undefined ? null : resolveSession(authDeps(), token);
};

// For pages: a visitor without a valid session is sent to the login page.
export const requireUser = async (): Promise<AuthUser> => {
    const user = await getCurrentUser();
    if (!user) redirect(LOGIN_PATH);
    return user;
};

// For the login and registration pages: someone who is already signed in has nothing to do there.
export const redirectIfSignedIn = async (): Promise<void> => {
    if (await getCurrentUser()) redirect(STUDY_PATH);
};

// For Server Actions, which must answer the caller instead of redirecting it. Every action starts with this.
export const requireUserForAction = async (): Promise<ActionResult<AuthUser>> => {
    const user = await getCurrentUser();
    return user
        ? { ok: true, data: user }
        : { ok: false, code: 'signed_out', message: 'Your session has ended. Log in again.' };
};
