import { describe, expect, it } from 'vitest';
import { OPEN_SIDEBAR, parseSidebarPreference, serializeSidebarPreference } from './sidebar-preference';

describe('parseSidebarPreference', () => {
    it('is the open sidebar with every domain unfolded when there is no cookie', () => {
        expect(parseSidebarPreference(undefined)).toEqual(OPEN_SIDEBAR);
        expect(OPEN_SIDEBAR).toEqual({ hidden: false, folded: [] });
    });

    it('reads a hidden sidebar and the domains folded', () => {
        const raw = JSON.stringify({ hidden: true, folded: ['security', 'deployment'] });

        expect(parseSidebarPreference(raw)).toEqual({ hidden: true, folded: ['security', 'deployment'] });
    });

    it('returns what serializeSidebarPreference wrote', () => {
        const preference = { hidden: true, folded: ['development'] };

        expect(parseSidebarPreference(serializeSidebarPreference(preference))).toEqual(preference);
    });

    it.each([
        ['empty', ''],
        ['not JSON', '{hidden:true'],
        ['not an object', '"hidden"'],
        ['null', 'null'],
        ['a list', '[true, []]'],
        ['hidden of the wrong type', JSON.stringify({ hidden: 'yes', folded: [] })],
        ['hidden missing', JSON.stringify({ folded: ['security'] })],
        ['folded missing', JSON.stringify({ hidden: true })],
        ['folded not a list', JSON.stringify({ hidden: true, folded: 'security' })],
        ['folded with a number in it', JSON.stringify({ hidden: true, folded: ['security', 3] })],
        ['too many folded domains', JSON.stringify({ hidden: true, folded: Array.from({ length: 51 }, String) })],
        ['a very long domain', JSON.stringify({ hidden: true, folded: ['x'.repeat(101)] })],
    ])('is open, not half-read, when the cookie is malformed: %s', (_description, raw) => {
        expect(parseSidebarPreference(raw)).toEqual(OPEN_SIDEBAR);
    });

    it('ignores fields it does not know', () => {
        const raw = JSON.stringify({ hidden: true, folded: [], theme: 'dark' });

        expect(parseSidebarPreference(raw)).toEqual({ hidden: true, folded: [] });
    });
});
