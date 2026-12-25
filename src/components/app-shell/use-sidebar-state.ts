import { useState } from 'react';
import { rememberSidebarHidden } from '@/lib/remember-sidebar';
import { useSidebarHidden } from './use-sidebar-preference';

type SidebarState = {
    // The choice for large screens, from the cookie.
    collapsed: boolean;
    toggleCollapsed: () => void;
    // The menu on small screens: closed on every page load and never remembered.
    menuOpen: boolean;
    toggleMenu: () => void;
};

export const useSidebarState = (hiddenOnServer: boolean): SidebarState => {
    const collapsed = useSidebarHidden(hiddenOnServer);
    const [menuOpen, setMenuOpen] = useState(false);

    return {
        collapsed,
        toggleCollapsed: () => rememberSidebarHidden(!collapsed),
        menuOpen,
        toggleMenu: () => setMenuOpen(!menuOpen),
    };
};
