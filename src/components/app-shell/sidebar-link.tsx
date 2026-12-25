'use client';

import Link from 'next/link';
import { useContext, type JSX, type ReactNode } from 'react';
import { CloseMenuContext } from './close-menu-context';

type SidebarLinkProps = {
    href: string;
    current: boolean;
    aside?: ReactNode;
    children: ReactNode;
};

// The current page is marked by weight as well as background, so it does not rely on color. Following the link closes
// the menu even when it leads to the page already open, where no navigation would do it.
export const SidebarLink = ({ href, current, aside, children }: SidebarLinkProps): JSX.Element => {
    const closeMenu = useContext(CloseMenuContext);

    return (
        <Link
            href={href}
            onClick={closeMenu}
            aria-current={current ? 'page' : undefined}
            className="flex items-baseline justify-between gap-3 rounded-lg px-2.5 py-1.5 text-[0.9375rem] hover:bg-soft aria-[current=page]:bg-soft aria-[current=page]:font-semibold"
        >
            <span>{children}</span>
            {aside}
        </Link>
    );
};
