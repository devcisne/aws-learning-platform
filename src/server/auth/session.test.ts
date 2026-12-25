import { createHash } from 'node:crypto';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { sessions, users } from '../db/schema';
import { createSession, endSession, resolveSession, SESSION_DURATION_MS } from './session';
import { createTestAuthDeps, DAY_MS, START } from './test-support';
import type { AuthUser } from './types';

const insertUser = async (deps: ReturnType<typeof createTestAuthDeps>, id = 'u1'): Promise<void> => {
    await deps.db.insert(users).values({
        id,
        email: `${id}@example.com`,
        name: id,
        passwordHash: 'not-a-real-hash',
        createdAt: START,
    });
};

describe('sessions', () => {
    it('lasts 30 days from creation', async () => {
        const deps = createTestAuthDeps();
        await insertUser(deps);

        const session = await createSession(deps, 'u1');

        expect(SESSION_DURATION_MS).toBe(30 * DAY_MS);
        expect(session.expiresAt).toBe(START + 30 * DAY_MS);
    });

    it('hands out 32 random bytes and stores only their SHA-256 hash', async () => {
        const deps = createTestAuthDeps();
        await insertUser(deps);

        const { token } = await createSession(deps, 'u1');

        expect(Buffer.from(token, 'base64url')).toHaveLength(32);
        const stored = await deps.db.select().from(sessions);
        expect(stored).toHaveLength(1);
        expect(stored[0]?.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
        expect(JSON.stringify(stored)).not.toContain(token);
    });

    it('gives every session a different token', async () => {
        const deps = createTestAuthDeps();
        await insertUser(deps);

        const tokens = await Promise.all([createSession(deps, 'u1'), createSession(deps, 'u1')]);

        expect(tokens[0].token).not.toBe(tokens[1].token);
    });

    describe('resolveSession', () => {
        it('returns the user for a valid token, with exactly id, email and name', async () => {
            const deps = createTestAuthDeps();
            await insertUser(deps);
            const { token } = await createSession(deps, 'u1');

            const user = await resolveSession(deps, token);

            expect(user).toEqual({ id: 'u1', email: 'u1@example.com', name: 'u1' });
            expect(Object.keys(user ?? {}).sort()).toEqual(['email', 'id', 'name']);
        });

        it('has no password hash in the type callers receive', () => {
            expectTypeOf<AuthUser>().not.toHaveProperty('passwordHash');
            expectTypeOf<keyof AuthUser>().toEqualTypeOf<'id' | 'email' | 'name'>();
        });

        it('treats a token that matches no session as signed out', async () => {
            const deps = createTestAuthDeps();
            await insertUser(deps);
            await createSession(deps, 'u1');

            expect(await resolveSession(deps, 'x'.repeat(43))).toBeNull();
            expect(await resolveSession(deps, '')).toBeNull();
        });

        it('is valid just before the expiry and signed out from that moment on', async () => {
            const deps = createTestAuthDeps();
            await insertUser(deps);
            const { token, expiresAt } = await createSession(deps, 'u1');

            expect(await resolveSession({ ...deps, now: () => expiresAt - 1 }, token)).not.toBeNull();
            expect(await resolveSession({ ...deps, now: () => expiresAt }, token)).toBeNull();
            expect(await resolveSession({ ...deps, now: () => expiresAt + 40 * DAY_MS }, token)).toBeNull();
        });

        it('does not extend the session', async () => {
            const deps = createTestAuthDeps();
            await insertUser(deps);
            const { token, expiresAt } = await createSession(deps, 'u1');

            await resolveSession({ ...deps, now: () => START + 29 * DAY_MS }, token);

            const [stored] = await deps.db.select().from(sessions);
            expect(stored?.expiresAt).toBe(expiresAt);
        });

        it('lets several requests with one session all succeed and leaves the session in place', async () => {
            const deps = createTestAuthDeps();
            await insertUser(deps);
            const { token } = await createSession(deps, 'u1');

            const results = await Promise.all(Array.from({ length: 10 }, () => resolveSession(deps, token)));

            expect(results.every((user) => user?.id === 'u1')).toBe(true);
            expect(await deps.db.select().from(sessions)).toHaveLength(1);
        });
    });

    describe('endSession', () => {
        it('deletes the session so the old token no longer works, and keeps the user’s other sessions', async () => {
            const deps = createTestAuthDeps();
            await insertUser(deps);
            const first = await createSession(deps, 'u1');
            const second = await createSession(deps, 'u1');

            await endSession(deps, first.token);

            expect(await resolveSession(deps, first.token)).toBeNull();
            expect(await resolveSession(deps, second.token)).not.toBeNull();
        });

        it('does nothing for an unknown token', async () => {
            const deps = createTestAuthDeps();

            await expect(endSession(deps, 'unknown')).resolves.toBeUndefined();
        });
    });
});
