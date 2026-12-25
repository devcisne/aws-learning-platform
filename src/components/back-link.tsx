import Link from 'next/link';
import type { JSX } from 'react';

type BackLinkProps = {
    href: string;
    to: string;
};

// Only for a page without a sidebar, such as the error page. Where the sidebar is, it leads back.
export const BackLink = ({ href, to }: BackLinkProps): JSX.Element => (
    <Link href={href} className="link">
        ← Back to {to}
    </Link>
);
