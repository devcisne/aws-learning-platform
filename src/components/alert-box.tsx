import type { JSX, ReactNode } from 'react';

// A message that something could not be shown, announced by screen readers as soon as it appears.
export const AlertBox = ({ children }: { children: ReactNode }): JSX.Element => (
    <div role="alert" className="rounded-lg border border-negative bg-negative-bg px-4 py-3 text-negative">
        {children}
    </div>
);
