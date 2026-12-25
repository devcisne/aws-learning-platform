import { createHash } from 'node:crypto';
import { and, eq, gt, lte, type SQL } from 'drizzle-orm';
import { sessions, users } from '../db/schema';
import type { AuthDeps, AuthSession, AuthUser } from './types';
import { userColumns } from './users';

export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;

// The token is already random and long, so a fast hash is enough; its only purpose is that a copy of the database
// cannot be used to sign in.
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

// The session ends 30 days after login whatever happens in between: Server Components cannot set cookies, so it
// could not be extended anyway.
export const newSession = (
    deps: Pick<AuthDeps, 'now' | 'randomBytes'>,
    userId: string,
): { session: AuthSession; row: typeof sessions.$inferInsert } => {
    const token = deps.randomBytes(TOKEN_BYTES).toString('base64url');
    const createdAt = deps.now();
    const expiresAt = createdAt + SESSION_DURATION_MS;
    return { session: { token, expiresAt }, row: { tokenHash: hashToken(token), userId, expiresAt, createdAt } };
};

export const createSession = async (deps: AuthDeps, userId: string): Promise<AuthSession> => {
    const { session, row } = newSession(deps, userId);
    await deps.db.insert(sessions).values(row);
    return session;
};

// A token that matches nothing, or only an expired session, is the same as no token: signed out.
export const resolveSession = async (deps: AuthDeps, token: string): Promise<AuthUser | null> => {
    const [user] = await deps.db
        .select(userColumns)
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, deps.now())));
    return user ?? null;
};

// Logout. Ending a session that does not exist is not an error: the outcome is what the caller wanted.
export const endSession = async (deps: AuthDeps, token: string): Promise<void> => {
    await deps.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
};

// Expired rows are no longer used for anything, so they are removed when their user next logs in.
export const expiredSessionsOf = (userId: string, now: number): SQL | undefined =>
    and(eq(sessions.userId, userId), lte(sessions.expiresAt, now));
