import { describe, expect, it, vi } from 'vitest';
import { load } from './loaded';

describe('load', () => {
    it('holds what was read', async () => {
        await expect(load('numbers', () => Promise.resolve(3))).resolves.toEqual({ ok: true, data: 3 });
    });

    it('turns a failure into a value and logs it once, with what was being loaded', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const failure = new Error('database is locked');

        await expect(load('your progress', () => Promise.reject(failure))).resolves.toEqual({ ok: false });

        expect(log).toHaveBeenCalledOnce();
        expect(log).toHaveBeenCalledWith('[study] Could not load your progress', failure);
        log.mockRestore();
    });
});
