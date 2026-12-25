'use client';

import type { JSX, ReactNode } from 'react';
import { CloseMenuContext } from './close-menu-context';
import { PanelFrame } from './panel-frame';
import { useSidebarState } from './use-sidebar-state';

type SidebarFrameProps = {
    hiddenOnServer: boolean;
    children: ReactNode;
};

const SIDEBAR_ID = 'sidebar';

// The cookie decides whether the sidebar is hidden; the menu of small screens starts closed on every page.
export const SidebarFrame = ({ hiddenOnServer, children }: SidebarFrameProps): JSX.Element => {
    const { collapsed, toggleCollapsed, menuOpen, toggleMenu, closeMenu } = useSidebarState(hiddenOnServer);

    return (
        <PanelFrame
            id={SIDEBAR_ID}
            collapsed={collapsed}
            onToggleCollapsed={toggleCollapsed}
            menuOpen={menuOpen}
            onToggleMenu={toggleMenu}
            hideLabel="Hide sidebar"
            showLabel="Show sidebar"
            menuLabel="Menu"
        >
            <CloseMenuContext value={closeMenu}>{children}</CloseMenuContext>
        </PanelFrame>
    );
};
