import { useState } from 'react';
import { rememberSidebarHidden } from '@/lib/remember-sidebar';
import { useSidebarHidden } from './use-sidebar-preference';

type SidebarState = {
    collapsed: boolean;
    toggleCollapsed: () => void;
    // The menu on small screens: closed on every page load and never remembered.
    menuOpen: boolean;
    toggleMenu: () => void;
    closeMenu: () => void;
};

export const useSidebarState = (hiddenOnServer: boolean): SidebarState => {
    const collapsed = useSidebarHidden(hiddenOnServer);
    const [menuOpen, setMenuOpen] = useState(false);

    return {
        collapsed,
        toggleCollapsed: () => rememberSidebarHidden(!collapsed),
        menuOpen,
        toggleMenu: () => setMenuOpen(!menuOpen),
        closeMenu: () => setMenuOpen(false),
    };
};
