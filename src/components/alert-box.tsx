import type { JSX, ReactNode } from 'react';

// A message that something could not be shown, announced by screen readers as soon as it appears.
export const AlertBox = ({ children }: { children: ReactNode }): JSX.Element => (
    <div
        role="alert"
        className="rounded-xl border border-red-300/70 bg-red-50/70 px-3 py-2 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300"
    >
        {children}
    </div>
);
