import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

type SidebarLinkProps = {
    href: string;
    current: boolean;
    // What goes at the end of the row, such as a topic's accuracy.
    aside?: ReactNode;
    children: ReactNode;
};

// The current page is marked by weight as well as background, so it does not rely on color.
export const SidebarLink = ({ href, current, aside, children }: SidebarLinkProps): JSX.Element => (
    <Link
        href={href}
        aria-current={current ? 'page' : undefined}
        className="flex items-baseline justify-between gap-3 rounded-lg px-2.5 py-1.5 text-[0.9375rem] hover:bg-soft aria-[current=page]:bg-soft aria-[current=page]:font-semibold"
    >
        <span>{children}</span>
        {aside}
    </Link>
);
