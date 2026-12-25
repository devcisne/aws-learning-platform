import { eq } from 'drizzle-orm';
import { sessions, users } from '../db/schema';
import type { AppDatabase } from '../db/connection';
import { parseInput } from '../parse-input';
import { hashPassword } from './password';
import { emailSchema, nameSchema, newPasswordSchema } from './schemas';
import type { AuthDeps, AuthUser } from './types';
import { newUserRow, userColumns } from './users';

export type SetAccountInput = {
    email: string;
    password: string;
    // Only used, and then required, when the email has no account yet.
    name?: string;
};

export type SetAccountOutcome =
    | { kind: 'created'; user: AuthUser }
    | { kind: 'password_reset'; user: AuthUser; sessionsEnded: number };

// Lets the command ask for a name only when it is needed.
export const accountExists = async (db: AppDatabase, email: string): Promise<boolean> => {
    const [account] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, parseInput(emailSchema, email)));
    return account !== undefined;
};

// The logic of `pnpm account:set`. Registration may be closed; the owner still needs a way in. Setting a new
// password signs the account out everywhere, because the usual reason is that the old password is not trusted.
export const setAccountPassword = async (deps: AuthDeps, input: SetAccountInput): Promise<SetAccountOutcome> => {
    const email = parseInput(emailSchema, input.email);
    const password = parseInput(newPasswordSchema, input.password);
    const passwordHash = await hashPassword(password, deps.bcryptCost);

    // Hashing is asynchronous, so it happens before the transaction, which better-sqlite3 runs synchronously.
    // "Immediate" takes the write lock at the start: the command may run while the server is writing, and a read
    // that later upgrades to a write would fail instead of waiting.
    return deps.db.transaction(
        (tx): SetAccountOutcome => {
            const [existing] = tx.select(userColumns).from(users).where(eq(users.email, email)).all();
            if (existing) {
                tx.update(users).set({ passwordHash }).where(eq(users.id, existing.id)).run();
                const { changes } = tx.delete(sessions).where(eq(sessions.userId, existing.id)).run();
                return { kind: 'password_reset', user: existing, sessionsEnded: changes };
            }
            const name = parseInput(nameSchema, input.name);
            const user = tx
                .insert(users)
                .values(newUserRow(deps, { email, name, passwordHash }))
                .returning(userColumns)
                .get();
            return { kind: 'created', user };
        },
        { behavior: 'immediate' },
    );
};
