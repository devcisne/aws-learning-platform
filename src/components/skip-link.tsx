import type { JSX } from 'react';

// The id of the `<main>` that the link jumps to. A page that has a panel before its content (the sidebar, the exam's
// question list) gives its `<main>` this id and `tabIndex={-1}`, so a keyboard user does not tab through the panel
// first and the jump moves focus, and not just the view, to the content.
export const MAIN_CONTENT_ID = 'main-content';

// Invisible until it has focus, and then the first thing on the page.
export const SkipLink = (): JSX.Element => (
    <a
        href={`#${MAIN_CONTENT_ID}`}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-16 focus:z-30 focus:rounded-lg focus:border focus:border-control focus:bg-panel focus:px-4 focus:py-2 focus:font-medium"
    >
        Skip to main content
    </a>
);
