import Link from 'next/link';
import type { JSX } from 'react';

type BackLinkProps = {
    href: string;
    // Where it goes, in words: "study" reads "← Back to study".
    to: string;
};

export const BackLink = ({ href, to }: BackLinkProps): JSX.Element => (
    <Link href={href} className="text-sm text-blue-700 hover:underline dark:text-blue-300">
        ← Back to {to}
    </Link>
);
