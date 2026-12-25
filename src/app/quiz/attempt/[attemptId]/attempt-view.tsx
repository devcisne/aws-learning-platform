'use client';

import { useEffect, useRef, type JSX, type ReactNode } from 'react';

type AttemptViewProps = {
    running: boolean;
    children: ReactNode;
};

// Stays in place when the questions are swapped for the summary, so it can move focus to the summary's heading: the
// screen changed under a keyboard or screen reader user. An attempt already finished on opening gets no move.
export const AttemptView = ({ running, children }: AttemptViewProps): JSX.Element => {
    const container = useRef<HTMLDivElement>(null);
    const wasRunning = useRef(running);

    useEffect(() => {
        if (wasRunning.current && !running) container.current?.querySelector('h1')?.focus();
        wasRunning.current = running;
    }, [running]);

    return <div ref={container}>{children}</div>;
};
