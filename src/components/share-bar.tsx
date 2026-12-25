import type { JSX } from 'react';

// A share drawn as a bar, under the figure or the words that say the same thing (an accuracy, the position in a quiz),
// which is why it is hidden from screen readers. The space above belongs to the bar, so a placeholder shown while the
// figure loads has it too and nothing moves when the figure arrives.
export const ShareBar = ({ percent }: { percent: number }): JSX.Element => (
    <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-ink" style={{ width: `${percent}%` }} />
    </div>
);
