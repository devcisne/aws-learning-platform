import Link from 'next/link';
import type { JSX } from 'react';

type BackLinkProps = {
    href: string;
    to: string;
};

// For a page whose way up is not otherwise on screen: one without a sidebar, such as the error page, or a lesson,
// which the sidebar places under its topic.
export const BackLink = ({ href, to }: BackLinkProps): JSX.Element => (
    <Link href={href} className="link">
        ← Back to {to}
    </Link>
);
