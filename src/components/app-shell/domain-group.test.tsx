import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { rememberDomainFolded } from '@/lib/remember-sidebar';
import { parseSidebarPreference, SIDEBAR_COOKIE } from '@/lib/sidebar-preference';
import { DomainGroup } from './domain-group';

const storedFolded = (): readonly string[] => {
    const pair = document.cookie.split('; ').find((entry) => entry.startsWith(`${SIDEBAR_COOKIE}=`));
    return parseSidebarPreference(pair === undefined ? undefined : decodeURIComponent(pair.split('=')[1] ?? '')).folded;
};

type Setup = { foldedOnServer?: boolean; cookieFolds?: boolean; holdsCurrentTopic?: boolean };

// The server and the cookie agree unless a test says otherwise.
const showGroup = ({
    foldedOnServer = false,
    cookieFolds = foldedOnServer,
    holdsCurrentTopic = false,
}: Setup = {}): HTMLDetailsElement => {
    if (cookieFolds) rememberDomainFolded('security', true);
    render(
        <DomainGroup
            slug="security"
            title="Security"
            foldedOnServer={foldedOnServer}
            holdsCurrentTopic={holdsCurrentTopic}
        >
            <p>The topics</p>
        </DomainGroup>,
    );
    const details = screen.getByText('Security').closest('details');
    if (!details) throw new Error('The domain is not in a <details>.');
    return details;
};

beforeEach(() => {
    document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

describe('a domain in the sidebar', () => {
    it('is open unless the cookie says folded', () => {
        expect(showGroup()).toHaveProperty('open', true);
    });

    it('is folded when the cookie says so', () => {
        expect(showGroup({ foldedOnServer: true })).toHaveProperty('open', false);
    });

    it('shows what the cookie says when the page was rendered with an outdated server value', () => {
        expect(showGroup({ foldedOnServer: false, cookieFolds: true })).toHaveProperty('open', false);
    });

    it('follows a change of the preference made elsewhere', () => {
        const details = showGroup();

        act(() => rememberDomainFolded('security', true));

        expect(details.open).toBe(false);
    });

    it('folds and unfolds when its title is pressed, remembering each choice', () => {
        const details = showGroup();

        fireEvent.click(screen.getByText('Security'));

        expect(details.open).toBe(false);
        expect(storedFolded()).toEqual(['security']);

        fireEvent.click(screen.getByText('Security'));

        expect(details.open).toBe(true);
        expect(storedFolded()).toEqual([]);
    });

    it('does not write the cookie just by being shown', () => {
        showGroup();

        expect(document.cookie).not.toContain(SIDEBAR_COOKIE);
    });
});

describe('the domain of the current topic', () => {
    it('is open although the cookie says folded', () => {
        expect(showGroup({ foldedOnServer: true, holdsCurrentTopic: true })).toHaveProperty('open', true);
    });

    it('stays open when the preference changes elsewhere, until the person folds it', () => {
        const details = showGroup({ foldedOnServer: true, holdsCurrentTopic: true });

        act(() => rememberDomainFolded('security', true));
        expect(details.open).toBe(true);

        fireEvent.click(screen.getByText('Security'));
        expect(details.open).toBe(false);
        expect(storedFolded()).toEqual(['security']);
    });

    it('is not remembered as unfolded by having been opened by the page', () => {
        const details = showGroup({ foldedOnServer: true, holdsCurrentTopic: true });

        fireEvent.click(screen.getByText('Security'));
        fireEvent.click(screen.getByText('Security'));

        expect(details.open).toBe(true);
        expect(storedFolded()).toEqual([]);
    });
});
