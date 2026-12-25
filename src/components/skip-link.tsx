import type { JSX } from 'react';

// A `<main>` with this id and `tabIndex={-1}` makes the jump move focus, and not just the view, past the panel.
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
