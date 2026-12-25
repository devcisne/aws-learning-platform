import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../db/test-database';
import { authDeps, isSignupAllowed, signupAllowed } from './auth-deps';
import { BCRYPT_COST } from './password';

const db = createTestDatabase();
vi.mock('../db/app-database', () => ({ getAppDatabase: () => db }));

describe('isSignupAllowed', () => {
    it('is true only for the exact value `true`', () => {
        expect(isSignupAllowed('true')).toBe(true);
    });

    it.each([undefined, '', 'false', 'TRUE', 'True', '1', 'yes', ' true', 'true '])('is false for %j', (setting) => {
        expect(isSignupAllowed(setting)).toBe(false);
    });
});

describe('signupAllowed', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('reads the setting each time it is called, so changing it needs no rebuild', () => {
        vi.stubEnv('ALLOW_SIGNUP', 'true');
        expect(signupAllowed()).toBe(true);

        vi.stubEnv('ALLOW_SIGNUP', 'false');
        expect(signupAllowed()).toBe(false);

        vi.stubEnv('ALLOW_SIGNUP', undefined);
        expect(signupAllowed()).toBe(false);
    });
});

describe('authDeps', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('uses the shared database and the production password cost', () => {
        const deps = authDeps();

        expect(deps.db).toBe(db);
        expect(deps.bcryptCost).toBe(BCRYPT_COST);
    });

    it.each([
        ['true', true],
        ['false', false],
        [undefined, false],
    ])('allows registration when ALLOW_SIGNUP is %j: %s', (setting, allowed) => {
        vi.stubEnv('ALLOW_SIGNUP', setting);

        expect(authDeps().allowSignup).toBe(allowed);
    });
});

describe('BCRYPT_COST', () => {
    it('is the agreed production cost', () => {
        expect(BCRYPT_COST).toBe(12);
    });
});
