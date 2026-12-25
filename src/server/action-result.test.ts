import { describe, expect, it } from 'vitest';
import { toActionResult } from './action-result';
import { DomainError } from './errors';

describe('toActionResult', () => {
    it('wraps what the operation returns', async () => {
        await expect(toActionResult(() => Promise.resolve(42))).resolves.toEqual({ ok: true, data: 42 });
    });

    it('turns an expected failure into a result with its code and message', async () => {
        const result = await toActionResult(() => Promise.reject(new DomainError('conflict', 'Already there.')));

        expect(result).toEqual({ ok: false, code: 'conflict', message: 'Already there.' });
    });

    it('lets anything else through, because it is a bug and must not look like an answer', async () => {
        const bug = new TypeError('boom');

        await expect(toActionResult(() => Promise.reject(bug))).rejects.toBe(bug);
    });

    it('lets a thrown redirect through, since Next.js needs it to navigate', async () => {
        const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;push;/study;307;' });

        await expect(
            toActionResult(() => {
                throw redirect;
            }),
        ).rejects.toBe(redirect);
    });
});
