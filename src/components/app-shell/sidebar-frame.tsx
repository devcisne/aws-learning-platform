'use client';

import type { JSX, ReactNode } from 'react';
import { useSidebarState } from './use-sidebar-state';

type SidebarFrameProps = {
    // Whether the cookie says hidden, as the server read it.
    hiddenOnServer: boolean;
    // The navigation, rendered on the server.
    children: ReactNode;
};

export const SIDEBAR_ID = 'sidebar';

// Without a script the buttons do nothing, so the sidebar is shown and they are not.
const NO_SCRIPT_STYLE = `#${SIDEBAR_ID}{display:block!important}[data-needs-script]{display:none!important}`;

const buttonClasses = 'rounded-lg border border-control bg-panel text-ink hover:bg-soft';

// The buttons are outside the navigation, so hiding it never hides them. The stylesheet works from `data-collapsed`
// (large screens) and `data-menu` (small ones); `display: none` also removes the links from the tab order.
export const SidebarFrame = ({ hiddenOnServer, children }: SidebarFrameProps): JSX.Element => {
    const { collapsed, toggleCollapsed, menuOpen, toggleMenu } = useSidebarState(hiddenOnServer);

    return (
        <>
            <noscript>
                <style>{NO_SCRIPT_STYLE}</style>
            </noscript>
            <header data-needs-script className="flex items-center border-b border-line px-4 py-2 lg:hidden">
                <button
                    type="button"
                    onClick={toggleMenu}
                    aria-expanded={menuOpen}
                    aria-controls={SIDEBAR_ID}
                    className={`${buttonClasses} px-3 py-1.5 font-medium`}
                >
                    Menu
                </button>
            </header>
            <button
                type="button"
                data-needs-script
                onClick={toggleCollapsed}
                aria-expanded={!collapsed}
                aria-controls={SIDEBAR_ID}
                aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
                className={`${buttonClasses} fixed left-3 top-3 z-20 flex h-10 w-10 items-center justify-center max-lg:hidden`}
            >
                <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                >
                    <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" />
                    <path d="M7.75 3.75v12.5" />
                </svg>
            </button>
            <div
                id={SIDEBAR_ID}
                data-collapsed={collapsed}
                data-menu={menuOpen ? 'open' : 'closed'}
                className="border-b border-line max-lg:data-[menu=closed]:hidden lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:data-[collapsed=true]:hidden"
            >
                {children}
            </div>
        </>
    );
};
