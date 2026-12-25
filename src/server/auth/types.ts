import type { AppDatabase } from '../db/connection';

// Everything the auth functions depend on, passed in so tests can use a memory database, a fixed clock and a low
// bcrypt cost.
export type AuthDeps = {
    db: AppDatabase;
    // Milliseconds since the Unix epoch.
    now: () => number;
    bcryptCost: number;
    randomBytes: (size: number) => Buffer;
    // Whether registration is open. Read from `ALLOW_SIGNUP` once, where the dependencies are built.
    allowSignup: boolean;
};

// The signed-in user as callers see them. It is built column by column, so there is no password hash to leak.
export type AuthUser = { id: string; email: string; name: string };

// `token` is the secret that goes in the cookie; only its hash is stored.
export type AuthSession = { token: string; expiresAt: number };

export type SignedIn = { user: AuthUser; session: AuthSession };
