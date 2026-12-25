import { randomBytes } from 'node:crypto';
import { sessions, users } from '../db/schema';
import { createTestDatabase } from '../db/test-database';
import { DomainError } from '../errors';
import type { AuthDeps } from './types';

export const START = Date.UTC(2026, 0, 15, 12, 0, 0);
export const DAY_MS = 24 * 60 * 60 * 1000;

// Registration is closed by default, as in production. bcrypt cost 4 is its minimum and keeps tests fast.
export const createTestAuthDeps = (overrides: Partial<AuthDeps> = {}): AuthDeps => ({
    db: createTestDatabase(),
    now: () => START,
    bcryptCost: 4,
    randomBytes,
    allowSignup: false,
    ...overrides,
});

// What is stored, for tests outside src/server, which may not read the database themselves.
export const storedAccounts = async (deps: AuthDeps): Promise<{ users: number; sessionExpiries: number[] }> => ({
    users: (await deps.db.select().from(users)).length,
    sessionExpiries: (await deps.db.select().from(sessions)).map((session) => session.expiresAt),
});

// The DomainError an operation fails with. Anything else, or no failure, fails the test.
export const failureOf = async (operation: Promise<unknown>): Promise<DomainError> => {
    const error = await operation.then(
        () => undefined,
        (reason: unknown) => reason,
    );
    if (!(error instanceof DomainError)) throw new Error(`Expected a DomainError, got ${String(error)}`);
    return error;
};

export const validRegistration = {
    email: 'Ada@Example.com ',
    name: 'Ada Lovelace',
    password: 'correct horse battery',
};
