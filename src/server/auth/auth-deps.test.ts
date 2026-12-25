import { describe, expect, it } from 'vitest';
import { isSignupAllowed } from './auth-deps';
import { BCRYPT_COST } from './password';

describe('isSignupAllowed', () => {
    it('is true only for the exact value `true`', () => {
        expect(isSignupAllowed('true')).toBe(true);
    });

    it.each([undefined, '', 'false', 'TRUE', 'True', '1', 'yes', ' true', 'true '])('is false for %j', (setting) => {
        expect(isSignupAllowed(setting)).toBe(false);
    });
});

describe('BCRYPT_COST', () => {
    it('is the agreed production cost', () => {
        expect(BCRYPT_COST).toBe(12);
    });
});
