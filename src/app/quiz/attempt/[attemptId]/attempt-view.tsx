'use client';

import { useEffect, useRef, type JSX, type ReactNode } from 'react';

type AttemptViewProps = {
    // Whether the attempt is still being answered. The page chooses what to show from it.
    running: boolean;
    children: ReactNode;
};

// Stays in place when the page swaps the questions for the summary, so it can notice that the attempt has just ended
// and move focus to the summary's heading: the screen changed under a keyboard or screen reader user. An attempt that
// is already finished when the page opens gets no focus move, as on any other page.
export const AttemptView = ({ running, children }: AttemptViewProps): JSX.Element => {
    const container = useRef<HTMLDivElement>(null);
    const wasRunning = useRef(running);

    useEffect(() => {
        if (wasRunning.current && !running) container.current?.querySelector('h1')?.focus();
        wasRunning.current = running;
    }, [running]);

    return <div ref={container}>{children}</div>;
};
