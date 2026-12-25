import { DomainError } from '../errors';
import { parseInput } from '../parse-input';
import { registrationSchema } from './schemas';
import { createSession } from './session';
import type { AuthDeps, SignedIn } from './types';
import { createUser } from './users';

// The setting is checked here and not only by hiding the form, because a Server Action can be called directly.
// It is checked first, so a closed registration does no hashing for anyone who tries.
export const register = async (deps: AuthDeps, input: unknown): Promise<SignedIn> => {
    if (!deps.allowSignup) throw new DomainError('signup_disabled', 'Registration is closed.');
    const user = await createUser(deps, parseInput(registrationSchema, input));
    return { user, session: await createSession(deps, user.id) };
};
