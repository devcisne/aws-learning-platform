import { eq } from 'drizzle-orm';
import { sessions, users } from '../db/schema';
import { DomainError } from '../errors';
import { parseInput } from '../parse-input';
import { DUMMY_PASSWORD_HASH, verifyPassword } from './password';
import { loginSchema } from './schemas';
import { expiredSessionsOf, newSession } from './session';
import type { AuthDeps, AuthSession, SignedIn } from './types';
import { userColumns } from './users';

const INVALID_CREDENTIALS_MESSAGE = 'Incorrect email or password.';

// Hashing takes a while, and `pnpm account:set` may replace the password meanwhile. So the session is only created
// if the stored hash is still the one that was verified, in the same transaction that creates it: a login with a
// password that was just replaced does not survive "signed out everywhere". "Immediate" takes the write lock first,
// so nothing can change the account between the check and the insert. Expired sessions go in the same transaction.
const startSession = (deps: AuthDeps, userId: string, verifiedHash: string): AuthSession | undefined =>
    deps.db.transaction(
        (tx) => {
            const [current] = tx
                .select({ passwordHash: users.passwordHash })
                .from(users)
                .where(eq(users.id, userId))
                .all();
            if (current?.passwordHash !== verifiedHash) return undefined;

            tx.delete(sessions).where(expiredSessionsOf(userId, deps.now())).run();
            const { session, row } = newSession(deps, userId);
            tx.insert(sessions).values(row).run();
            return session;
        },
        { behavior: 'immediate' },
    );

export const login = async (deps: AuthDeps, input: unknown): Promise<SignedIn> => {
    const { email, password } = parseInput(loginSchema, input);
    const [account] = await deps.db
        .select({ user: userColumns, passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.email, email));

    // The comparison runs even when there is no account, so both failures cost the same.
    const matches = await verifyPassword(password, account?.passwordHash ?? DUMMY_PASSWORD_HASH);
    const session = account && matches ? startSession(deps, account.user.id, account.passwordHash) : undefined;
    if (!account || !session) throw new DomainError('invalid_credentials', INVALID_CREDENTIALS_MESSAGE);
    return { user: account.user, session };
};
