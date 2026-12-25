import { describe, expect, it } from 'vitest';
import { loginSchema, MAX_PASSWORD_BYTES, registrationSchema } from './schemas';

const registration = { email: 'ada@example.com', name: 'Ada', password: 'correct horse' };

const firstIssue = (result: { success: boolean; error?: { issues: { message: string }[] } }): string | undefined =>
    result.error?.issues[0]?.message;

describe('registrationSchema', () => {
    it('trims and lowercases the email and trims the name, but keeps the password as typed', () => {
        const parsed = registrationSchema.parse({
            email: '  Ada@Example.COM ',
            name: '  Ada ',
            password: ' spaced out ',
        });

        expect(parsed).toEqual({ email: 'ada@example.com', name: 'Ada', password: ' spaced out ' });
    });

    it.each([
        ['a malformed email', { email: 'not-an-email' }, 'email'],
        ['a one-character name', { name: 'A' }, 'name'],
        ['a name that is only spaces', { name: '   ' }, 'name'],
        ['a password under 8 characters', { password: 'short' }, 'password'],
        ['a missing password', { password: undefined }, 'password'],
    ])('rejects %s with a message naming the field', (_label, override, field) => {
        const result = registrationSchema.safeParse({ ...registration, ...override });

        expect(result.success).toBe(false);
        expect(firstIssue(result)?.toLowerCase()).toContain(field);
    });

    it('accepts a password of exactly 72 bytes and rejects one of 73', () => {
        expect(
            registrationSchema.safeParse({ ...registration, password: 'a'.repeat(MAX_PASSWORD_BYTES) }).success,
        ).toBe(true);
        expect(
            registrationSchema.safeParse({ ...registration, password: 'a'.repeat(MAX_PASSWORD_BYTES + 1) }).success,
        ).toBe(false);
    });

    it('counts bytes, not characters: 25 euro signs are 75 bytes', () => {
        const result = registrationSchema.safeParse({ ...registration, password: '€'.repeat(25) });

        expect(result.success).toBe(false);
        expect(firstIssue(result)).toContain('72 bytes');
    });
});

describe('loginSchema', () => {
    it('normalizes the email like registration does', () => {
        expect(loginSchema.parse({ email: ' Ada@Example.com', password: 'x' })).toEqual({
            email: 'ada@example.com',
            password: 'x',
        });
    });

    it('does not apply the minimum length, so an old short password can still be tried', () => {
        expect(loginSchema.safeParse({ email: 'ada@example.com', password: 'x' }).success).toBe(true);
    });

    it('rejects an empty password and one that bcrypt would truncate', () => {
        expect(loginSchema.safeParse({ email: 'ada@example.com', password: '' }).success).toBe(false);
        expect(loginSchema.safeParse({ email: 'ada@example.com', password: 'a'.repeat(73) }).success).toBe(false);
    });
});
