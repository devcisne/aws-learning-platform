import type { JSX } from 'react';

// Hidden from screen readers: the figure or words above it say the same thing. The space above belongs to the bar, so
// a placeholder has it too and nothing moves when the figure arrives.
export const ShareBar = ({ percent }: { percent: number }): JSX.Element => (
    <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-ink" style={{ width: `${percent}%` }} />
    </div>
);
