import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSidebarPreference, subscribeToSidebarPreference, writeSidebarPreference } from './sidebar-store';
import { SIDEBAR_COOKIE } from './sidebar-preference';

const setCookie = (value: unknown): void => {
    document.cookie = `${SIDEBAR_COOKIE}=${encodeURIComponent(JSON.stringify(value))}; path=/`;
};

beforeEach(() => {
    document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the sidebar preference in the browser', () => {
    it('reads what the cookie says, and the open sidebar when it says nothing', () => {
        expect(readSidebarPreference()).toEqual({ hidden: false, folded: [] });

        setCookie({ hidden: true, folded: ['security'] });

        expect(readSidebarPreference()).toEqual({ hidden: true, folded: ['security'] });
    });

    it('returns the same object for as long as the cookie is the same, as a snapshot must', () => {
        setCookie({ hidden: true, folded: [] });

        expect(readSidebarPreference()).toBe(readSidebarPreference());
    });

    it('sees a cookie that changed behind its back', () => {
        setCookie({ hidden: true, folded: [] });
        readSidebarPreference();

        setCookie({ hidden: false, folded: ['deployment'] });

        expect(readSidebarPreference()).toEqual({ hidden: false, folded: ['deployment'] });
    });

    it('writes the cookie for the whole site and for a year', () => {
        const write = vi.spyOn(document, 'cookie', 'set');

        writeSidebarPreference({ hidden: true, folded: [] });

        expect(write).toHaveBeenCalledOnce();
        const written = String(write.mock.calls[0]?.[0]);
        expect(written).toContain('path=/');
        expect(written).toContain(`max-age=${365 * 24 * 60 * 60}`);
        expect(written).toContain('samesite=lax');
    });

    it('tells its subscribers about a write, until they unsubscribe', () => {
        const listener = vi.fn();
        const unsubscribe = subscribeToSidebarPreference(listener);

        writeSidebarPreference({ hidden: true, folded: [] });
        expect(listener).toHaveBeenCalledTimes(1);
        expect(readSidebarPreference().hidden).toBe(true);

        unsubscribe();
        writeSidebarPreference({ hidden: false, folded: [] });
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('still holds the choice for this page when the browser refuses cookies', () => {
        vi.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => undefined);

        writeSidebarPreference({ hidden: true, folded: ['security'] });

        expect(document.cookie).toBe('');
        expect(readSidebarPreference()).toEqual({ hidden: true, folded: ['security'] });
    });
});
