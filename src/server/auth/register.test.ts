import { describe, expect, it, vi } from 'vitest';
import { sessions, users } from '../db/schema';
import { DomainError } from '../errors';

import * as password from './password';
import { register } from './register';
import { resolveSession } from './session';
import { createTestAuthDeps, failureOf, validRegistration } from './test-support';

const open = (): ReturnType<typeof createTestAuthDeps> => createTestAuthDeps({ allowSignup: true });

describe('register', () => {
    it('creates the user with a normalized email and a bcrypt hash, and signs them in', async () => {
        const deps = open();

        const { user, session } = await register(deps, validRegistration);

        expect(user).toEqual({ id: expect.any(String) as string, email: 'ada@example.com', name: 'Ada Lovelace' });
        const [stored] = await deps.db.select().from(users);
        expect(stored?.passwordHash).toMatch(/^\$2[aby]\$04\$/);
        expect(stored?.passwordHash).not.toContain(validRegistration.password);
        expect(await resolveSession(deps, session.token)).toEqual(user);
    });

    it('never returns the password hash', async () => {
        const { user } = await register(open(), validRegistration);

        expect(Object.keys(user).sort()).toEqual(['email', 'id', 'name']);
    });

    it('refuses a duplicate email, whatever its case, and creates nothing', async () => {
        const deps = open();
        await register(deps, validRegistration);

        const error = await failureOf(
            register(deps, { ...validRegistration, email: 'ADA@example.COM', name: 'Other' }),
        );

        expect(error.code).toBe('conflict');
        expect(error.message).toMatch(/already exists/i);
        expect(await deps.db.select().from(users)).toHaveLength(1);
        expect(await deps.db.select().from(sessions)).toHaveLength(1);
    });

    it('lets one of two simultaneous registrations with one email win and gives the other the conflict error', async () => {
        const deps = open();

        const outcomes = await Promise.allSettled([
            register(deps, validRegistration),
            register(deps, { ...validRegistration, name: 'Second' }),
        ]);

        const rejected = outcomes.filter((outcome) => outcome.status === 'rejected');
        expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toBeInstanceOf(DomainError);
        expect((rejected[0]?.reason as DomainError).code).toBe('conflict');
        expect(await deps.db.select().from(users)).toHaveLength(1);
    });

    it.each([
        ['a malformed email', { email: 'nope' }, 'email'],
        ['a name under 2 characters', { name: 'A' }, 'name'],
        ['a password under 8 characters', { password: 'short' }, 'password'],
        ['a password over 72 bytes', { password: 'a'.repeat(73) }, 'password'],
    ])('refuses %s with a message naming the field and creates nothing', async (_label, override, field) => {
        const deps = open();

        const error = await failureOf(register(deps, { ...validRegistration, ...override }));

        expect(error.code).toBe('invalid');
        expect(error.message.toLowerCase()).toContain(field);
        expect(await deps.db.select().from(users)).toHaveLength(0);
    });

    it('treats input that is not an object as invalid', async () => {
        const error = await failureOf(register(open(), undefined));

        expect(error.code).toBe('invalid');
    });

    describe('when registration is disabled', () => {
        it('refuses a direct call, creates nothing and does no hashing', async () => {
            const hashing = vi.spyOn(password, 'hashPassword');
            const deps = createTestAuthDeps({ allowSignup: false });

            const error = await failureOf(register(deps, validRegistration));

            expect(error.code).toBe('signup_disabled');
            expect(await deps.db.select().from(users)).toHaveLength(0);
            expect(await deps.db.select().from(sessions)).toHaveLength(0);
            expect(hashing).not.toHaveBeenCalled();
            hashing.mockRestore();
        });
    });
});
