import { beforeEach, describe, expect, it } from 'vitest';
import { rememberDomainFolded, rememberSidebarHidden } from './remember-sidebar';
import { parseSidebarPreference, SIDEBAR_COOKIE } from './sidebar-preference';

// What the server would read: the value of the cookie, decoded.
const storedPreference = (): ReturnType<typeof parseSidebarPreference> => {
    const pair = document.cookie.split('; ').find((entry) => entry.startsWith(`${SIDEBAR_COOKIE}=`));
    return parseSidebarPreference(pair === undefined ? undefined : decodeURIComponent(pair.split('=')[1] ?? ''));
};

beforeEach(() => {
    document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

describe('remembering the sidebar in the browser', () => {
    it('stores that the sidebar is hidden, and that it is shown again', () => {
        rememberSidebarHidden(true);
        expect(storedPreference()).toEqual({ hidden: true, folded: [] });

        rememberSidebarHidden(false);
        expect(storedPreference()).toEqual({ hidden: false, folded: [] });
    });

    it('keeps the folded domains when the sidebar is hidden, and the other way round', () => {
        rememberDomainFolded('security', true);
        rememberSidebarHidden(true);
        rememberDomainFolded('deployment', true);

        expect(storedPreference()).toEqual({ hidden: true, folded: ['security', 'deployment'] });
    });

    it('stores a domain once however often it is folded, and forgets it when it is unfolded', () => {
        rememberDomainFolded('security', true);
        rememberDomainFolded('security', true);
        rememberDomainFolded('development', true);
        expect(storedPreference().folded).toEqual(['security', 'development']);

        rememberDomainFolded('security', false);
        expect(storedPreference().folded).toEqual(['development']);
    });

    it('starts again from an open sidebar when the cookie it finds is malformed', () => {
        document.cookie = `${SIDEBAR_COOKIE}=${encodeURIComponent('{"hidden":"yes"')}; path=/`;

        rememberDomainFolded('security', true);

        expect(storedPreference()).toEqual({ hidden: false, folded: ['security'] });
    });

    it('starts again when the cookie has an escape that cannot be decoded', () => {
        document.cookie = `${SIDEBAR_COOKIE}=%E0%A4%A; path=/`;

        rememberSidebarHidden(true);

        expect(storedPreference()).toEqual({ hidden: true, folded: [] });
    });
});
