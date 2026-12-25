import Link from 'next/link';
import type { JSX } from 'react';

type BackLinkProps = {
    href: string;
    // Where it goes, in words: "study" reads "← Back to study".
    to: string;
};

// Only for pages without a sidebar, such as the error and not-found pages. Where the sidebar is, it leads back.
export const BackLink = ({ href, to }: BackLinkProps): JSX.Element => (
    <Link href={href} className="link">
        ← Back to {to}
    </Link>
);
