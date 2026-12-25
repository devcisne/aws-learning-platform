'use client';

import type { JSX, ReactNode } from 'react';
import { PanelFrame } from './panel-frame';
import { useSidebarState } from './use-sidebar-state';

type SidebarFrameProps = {
    // Whether the cookie says hidden, as the server read it.
    hiddenOnServer: boolean;
    // The navigation, rendered on the server.
    children: ReactNode;
};

export const SIDEBAR_ID = 'sidebar';

// The sidebar is the panel whose state is remembered: the cookie decides whether it is hidden, the menu on small
// screens starts closed on every page.
export const SidebarFrame = ({ hiddenOnServer, children }: SidebarFrameProps): JSX.Element => {
    const { collapsed, toggleCollapsed, menuOpen, toggleMenu } = useSidebarState(hiddenOnServer);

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
            {children}
        </PanelFrame>
    );
};
