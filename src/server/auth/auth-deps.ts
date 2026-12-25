import 'server-only';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getAppDatabase } from '../db/app-database';
import { BCRYPT_COST } from './password';
import type { AuthDeps } from './types';

// Only the exact value `true` opens registration. "TRUE", "1" or "yes" do not, because a setting that is
// misspelled should leave the app closed.
export const isSignupAllowed = (setting: string | undefined): boolean => z.literal('true').safeParse(setting).success;

// Read on every call, never when the module loads, so a page that shows or hides registration follows the current
// setting instead of the one at build time.
export const signupAllowed = (): boolean => isSignupAllowed(process.env.ALLOW_SIGNUP);

// The real dependencies, for Server Actions, pages and the account command. Built per call, so each reads the
// current setting and the shared database connection.
export const authDeps = (): AuthDeps => ({
    db: getAppDatabase(),
    now: Date.now,
    bcryptCost: BCRYPT_COST,
    randomBytes,
    allowSignup: signupAllowed(),
});
