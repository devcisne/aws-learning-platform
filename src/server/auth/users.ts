import { users } from '../db/schema';
import { DomainError } from '../errors';
import { hashPassword } from './password';
import type { AuthDeps, AuthUser } from './types';

// The only columns that leave this module for callers. Selecting them one by one is what keeps the password hash
// out of every AuthUser.
export const userColumns = { id: users.id, email: users.email, name: users.name };

export const EMAIL_TAKEN_MESSAGE = 'An account with this email already exists.';

type NewUser = { email: string; name: string; passwordHash: string };

// Ids are random so they reveal nothing about how many accounts exist.
export const newUserRow = (deps: Pick<AuthDeps, 'now' | 'randomBytes'>, user: NewUser): typeof users.$inferInsert => ({
    id: deps.randomBytes(16).toString('hex'),
    createdAt: deps.now(),
    ...user,
});

// Input is already validated. The unique index decides between simultaneous registrations of one email, so the
// loser gets the conflict error instead of a database error, and no check-then-insert race exists.
export const createUser = async (
    deps: AuthDeps,
    input: { email: string; name: string; password: string },
): Promise<AuthUser> => {
    const passwordHash = await hashPassword(input.password, deps.bcryptCost);
    const [user] = await deps.db
        .insert(users)
        .values(newUserRow(deps, { email: input.email, name: input.name, passwordHash }))
        .onConflictDoNothing({ target: users.email })
        .returning(userColumns);
    if (!user) throw new DomainError('conflict', EMAIL_TAKEN_MESSAGE);
    return user;
};
