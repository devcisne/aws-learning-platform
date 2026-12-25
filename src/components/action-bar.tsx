import type { JSX, ReactNode } from 'react';

type ActionBarProps = {
    // The quiet actions: moving around, finishing early.
    start: ReactNode;
    // What the person is here to do next, with what it says about the screen.
    end: ReactNode;
};

// The bar at the foot of a question. It sticks to the bottom of the window while the question is longer than the
// window, but it is in the flow of the page and not fixed over it, so it never covers an option or the feedback, also
// at 200% zoom. It is as wide as the column of the page and not as the window.
export const ActionBar = ({ start, end }: ActionBarProps): JSX.Element => (
    <div role="group" aria-label="Question actions" className="sticky bottom-0 z-10 border-t border-line bg-panel">
        <div className="mx-auto flex w-full max-w-[43.75rem] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">{start}</div>
            <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">{end}</div>
        </div>
    </div>
);

// A button that is there but not asking for attention: text, underlined on hover, not a filled shape.
export const QUIET_BUTTON_CLASS =
    'rounded-lg px-1 py-1 text-muted underline decoration-1 underline-offset-4 hover:text-ink disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60';
