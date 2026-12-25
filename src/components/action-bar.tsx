import type { JSX, ReactNode } from 'react';

type ActionBarProps = {
    start: ReactNode;
    end: ReactNode;
};

// Sticky, so while it sticks it covers what scrolls beneath it: globals.css finds it through `data-sticky-bottom` and
// keeps keyboard focus clear of it. In a window too low for that it is static.
export const ActionBar = ({ start, end }: ActionBarProps): JSX.Element => (
    <div
        role="group"
        aria-label="Question actions"
        data-sticky-bottom=""
        className="sticky bottom-0 z-10 border-t border-line bg-panel [@media(max-height:32rem)]:static"
    >
        <div className="mx-auto flex w-full max-w-[43.75rem] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">{start}</div>
            <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">{end}</div>
        </div>
    </div>
);

export const QUIET_BUTTON_CLASS =
    'rounded-lg px-1 py-1 text-muted underline decoration-1 underline-offset-4 hover:text-ink disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60';
