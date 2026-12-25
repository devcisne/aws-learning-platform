import { register } from '@/server/auth/register';
import { validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import { cookieJar } from './next-mocks';

// Registers the user the page tests act as and puts their session cookie in the jar, as a browser would send it.
// Returns the user's id.
export const signIn = async (auth: AuthDeps): Promise<string> => {
    const { user, session } = await register({ ...auth, allowSignup: true }, validRegistration);
    cookieJar.values.set('session', session.token);
    return user.id;
};
