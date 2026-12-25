import { act, fireEvent, render, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberSidebarHidden } from '@/lib/remember-sidebar';
import { parseSidebarPreference, SIDEBAR_COOKIE } from '@/lib/sidebar-preference';
import { SidebarFrame } from './sidebar-frame';
import { SidebarLink } from './sidebar-link';

// jsdom computes neither layout nor media queries, so what is checked here is the state the stylesheet works from:
// `aria-expanded` on the buttons and `data-collapsed` / `data-menu` on the sidebar. That a collapsed sidebar is really
// gone, and out of the tab order, needs a browser.

const storedPreference = (): ReturnType<typeof parseSidebarPreference> => {
    const pair = document.cookie.split('; ').find((entry) => entry.startsWith(`${SIDEBAR_COOKIE}=`));
    return parseSidebarPreference(pair === undefined ? undefined : decodeURIComponent(pair.split('=')[1] ?? ''));
};

const frame = (hiddenOnServer: boolean): JSX.Element => (
    <SidebarFrame hiddenOnServer={hiddenOnServer}>
        <nav aria-label="Study">
            <SidebarLink href="/study" current={false}>
                Overview
            </SidebarLink>
        </nav>
    </SidebarFrame>
);

const setCookie = (hidden: boolean): void => {
    document.cookie = `${SIDEBAR_COOKIE}=${encodeURIComponent(JSON.stringify({ hidden, folded: [] }))}; path=/`;
};

// The server and the cookie agree unless a test says otherwise.
const showFrame = (hidden = false, cookieSays = hidden): void => {
    if (cookieSays) setCookie(true);
    render(frame(hidden));
};

const sidebar = (): HTMLElement => {
    const region = screen.getByRole('navigation', { name: 'Study' }).parentElement;
    if (!region) throw new Error('The navigation has no wrapper.');
    return region;
};

beforeEach(() => {
    document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

describe('the menu of small screens', () => {
    it('closes when a link inside it is followed, also one to the page that is already open', () => {
        showFrame();
        // jsdom cannot navigate; the click is only to be seen by the frame.
        const noNavigation = (event: Event): void => event.preventDefault();
        document.addEventListener('click', noNavigation);
        fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
        expect(sidebar()).toHaveAttribute('data-menu', 'open');

        fireEvent.click(screen.getByRole('link', { name: 'Overview' }));
        document.removeEventListener('click', noNavigation);

        expect(sidebar()).toHaveAttribute('data-menu', 'closed');
        expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('stays open for a click that is not on a link', () => {
        showFrame();
        fireEvent.click(screen.getByRole('button', { name: 'Menu' }));

        fireEvent.click(screen.getByRole('navigation', { name: 'Study' }));

        expect(sidebar()).toHaveAttribute('data-menu', 'open');
    });
});

describe('the toggle for large screens', () => {
    it('offers to hide a sidebar that is shown, and says it is expanded', () => {
        showFrame();

        const toggle = screen.getByRole('button', { name: 'Hide sidebar' });

        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(toggle).toHaveAttribute('aria-controls', sidebar().id);
        expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
    });

    it('starts collapsed, offering to show it, when the server read a hidden sidebar from the cookie', () => {
        showFrame(true);

        expect(screen.getByRole('button', { name: 'Show sidebar' })).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    });

    it('collapses and expands the sidebar, remembering each choice', () => {
        showFrame();
        const toggle = screen.getByRole('button', { name: 'Hide sidebar' });

        fireEvent.click(toggle);

        expect(toggle).toHaveAccessibleName('Show sidebar');
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
        expect(storedPreference().hidden).toBe(true);

        fireEvent.click(toggle);

        expect(toggle).toHaveAccessibleName('Hide sidebar');
        expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
        expect(storedPreference().hidden).toBe(false);
    });

    it('stays the same element, and keeps keyboard focus, when it collapses the sidebar', () => {
        showFrame();
        const toggle = screen.getByRole('button', { name: 'Hide sidebar' });
        toggle.focus();

        fireEvent.click(toggle);

        expect(screen.getByRole('button', { name: 'Show sidebar' })).toBe(toggle);
        expect(toggle).toHaveFocus();
    });

    it('is not inside the sidebar it hides, so hiding the sidebar does not hide it', () => {
        showFrame();

        expect(sidebar()).not.toContainElement(screen.getByRole('button', { name: 'Hide sidebar' }));
    });
});

describe('the cookie as the source of truth', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('shows what the cookie says when the page was rendered with an outdated server value', () => {
        // The router restored a page rendered while the sidebar was open; since then it was hidden.
        showFrame(false, true);

        expect(screen.getByRole('button', { name: 'Show sidebar' })).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    });

    it('hydrates with the server value without a mismatch, then shows what the cookie says', () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        // The server renders from its own value and cannot see the cookie of the browser.
        const container = document.createElement('div');
        container.innerHTML = renderToString(frame(false));
        document.body.append(container);
        setCookie(true);
        expect(container).toHaveTextContent('Menu');
        expect(container.querySelector('[aria-label="Hide sidebar"]')).not.toBeNull();

        act(() => {
            hydrateRoot(container, frame(false));
        });

        expect(logged).not.toHaveBeenCalled();
        expect(container.querySelector('[aria-label="Show sidebar"]')).not.toBeNull();
        container.remove();
    });

    it('follows a change of the preference made elsewhere on the page', () => {
        showFrame();

        act(() => rememberSidebarHidden(true));

        expect(screen.getByRole('button', { name: 'Show sidebar' })).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    });

    it('still toggles for the current page when the browser refuses cookies', () => {
        vi.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => undefined);
        showFrame();
        const toggle = screen.getByRole('button', { name: 'Hide sidebar' });

        fireEvent.click(toggle);

        expect(toggle).toHaveAccessibleName('Show sidebar');
        expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    });
});

describe('the menu for small screens', () => {
    it('is closed when the page opens, whatever the remembered choice for large screens', () => {
        showFrame(true);

        expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar()).toHaveAttribute('data-menu', 'closed');
    });

    it('opens and closes the sidebar without touching the choice for large screens or the cookie', () => {
        showFrame();
        const menu = screen.getByRole('button', { name: 'Menu' });
        expect(menu).toHaveAttribute('aria-controls', sidebar().id);

        fireEvent.click(menu);

        expect(menu).toHaveAttribute('aria-expanded', 'true');
        expect(sidebar()).toHaveAttribute('data-menu', 'open');
        expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
        expect(screen.getByRole('button', { name: 'Hide sidebar' })).toHaveAttribute('aria-expanded', 'true');
        expect(document.cookie).not.toContain(SIDEBAR_COOKIE);

        fireEvent.click(menu);

        expect(menu).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar()).toHaveAttribute('data-menu', 'closed');
        expect(document.cookie).not.toContain(SIDEBAR_COOKIE);
    });

    it('is not changed by the choice for large screens', () => {
        showFrame();

        fireEvent.click(screen.getByRole('button', { name: 'Hide sidebar' }));

        expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
        expect(sidebar()).toHaveAttribute('data-menu', 'closed');
    });
});

describe('the navigation', () => {
    it('is in the page once, for large and small screens alike', () => {
        showFrame();

        expect(screen.getAllByRole('navigation')).toHaveLength(1);
        expect(screen.getAllByRole('link', { name: 'Overview' })).toHaveLength(1);
    });
});
