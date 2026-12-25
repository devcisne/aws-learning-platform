import { describe, expect, it } from 'vitest';
import { BCRYPT_COST, DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './password';

describe('DUMMY_PASSWORD_HASH', () => {
    it('is a valid bcrypt hash whose cost equals the cost of real hashes', async () => {
        const [, version, cost, saltAndHash] = DUMMY_PASSWORD_HASH.split('$');
        expect(version).toMatch(/^2[aby]$/);
        expect(Number(cost)).toBe(BCRYPT_COST);
        expect(saltAndHash).toHaveLength(53);

        const real = await hashPassword('any password', BCRYPT_COST);
        expect(real.split('$')[2]).toBe(cost);
    });

    it('is a well-formed hash that nothing matches, so comparing against it just returns false', async () => {
        await expect(verifyPassword('any password', DUMMY_PASSWORD_HASH)).resolves.toBe(false);
        await expect(verifyPassword('', DUMMY_PASSWORD_HASH)).resolves.toBe(false);
    });
});

describe('hashPassword and verifyPassword', () => {
    it('verify the password that was hashed and no other', async () => {
        const stored = await hashPassword('correct horse', 4);

        await expect(verifyPassword('correct horse', stored)).resolves.toBe(true);
        await expect(verifyPassword('correct horse!', stored)).resolves.toBe(false);
    });
});
