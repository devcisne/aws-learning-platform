'use server';

import { redirect } from 'next/navigation';
import { toActionResult, type ActionFailure } from '@/server/action-result';
import { authDeps } from '@/server/auth/auth-deps';
import { login } from '@/server/auth/login';
import { register as createAccount } from '@/server/auth/register';
import { clearSessionCookie, readSessionToken, setSessionCookie } from '@/server/auth/request-session';
import { endSession } from '@/server/auth/session';
import type { LoginInput, RegistrationInput } from '@/server/auth/schemas';
import type { SignedIn } from '@/server/auth/types';
import { LOGIN_PATH, STUDY_PATH } from '@/server/paths';

// These three are public by nature: logging in and registering are what a visitor without a session does, and
// logging out must work whatever state the session is in. The domain functions validate the input again.

// A failure is returned. Success never returns: the user is sent on, and `redirect()` works by throwing, so it
// stays outside `toActionResult`, which would otherwise rethrow it as if it were a bug.
const startSession = async (signIn: () => Promise<SignedIn>): Promise<ActionFailure> => {
    const result = await toActionResult(async () => {
        const { session } = await signIn();
        await setSessionCookie(session);
    });
    if (!result.ok) return result;
    return redirect(STUDY_PATH);
};

export const logIn = async (input: LoginInput): Promise<ActionFailure> => startSession(() => login(authDeps(), input));

export const register = async (input: RegistrationInput): Promise<ActionFailure> =>
    startSession(() => createAccount(authDeps(), input));

// Ends the session on the server first, so the token is useless even if the cookie is not cleared. A missing or
// unknown session is not an error: the person wants to be logged out, and now they are.
export const logOut = async (): Promise<never> => {
    const token = await readSessionToken();
    if (token !== undefined) await endSession(authDeps(), token);
    await clearSessionCookie();
    return redirect(LOGIN_PATH);
};
