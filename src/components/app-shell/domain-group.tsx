'use client';

import { useState, type JSX, type ReactNode } from 'react';
import { rememberDomainFolded } from '@/lib/remember-sidebar';
import { useDomainFolded } from './use-sidebar-preference';

type DomainGroupProps = {
    slug: string;
    title: string;
    // Whether the cookie says folded, as the server read it.
    foldedOnServer: boolean;
    // The page is a topic of this domain, so it opens even if the cookie says folded, until the person folds it.
    // Opening it this way is not remembered.
    holdsCurrentTopic: boolean;
    // The topics, rendered on the server.
    children: ReactNode;
};

// A native <details>, so without a script it still opens and closes. Only a press on the title is the person's
// choice and is remembered; a `toggle` event would also fire when the page opens a domain by itself.
export const DomainGroup = ({
    slug,
    title,
    foldedOnServer,
    holdsCurrentTopic,
    children,
}: DomainGroupProps): JSX.Element => {
    const folded = useDomainFolded(slug, foldedOnServer);
    const [openedByPage, setOpenedByPage] = useState(holdsCurrentTopic);
    const open = openedByPage || !folded;

    return (
        <details open={open}>
            <summary
                onClick={(event) => {
                    // The state decides, not the browser, so the two cannot disagree.
                    event.preventDefault();
                    rememberDomainFolded(slug, open);
                    setOpenedByPage(false);
                }}
                className="cursor-pointer rounded-lg px-2.5 py-1.5 font-serif text-lg font-medium hover:bg-soft"
            >
                {title}
            </summary>
            {children}
        </details>
    );
};
