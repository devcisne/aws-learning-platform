import { useEffect, useState } from 'react';

type UseExamCountdownInput = {
    // Milliseconds since the Unix epoch, as the server sent them. Null when there is nothing to count down to.
    expiresAt: number | null;
    serverTime: number | null;
};

type UseExamCountdownResult = {
    // Null until the first tick in the browser, and when there is no deadline.
    remainingSeconds: number | null;
};

const getClockOffsetMs = (serverTime: number | null): number => (serverTime === null ? 0 : serverTime - Date.now());

const getRemainingSeconds = (expiresAt: number, clockOffsetMs: number): number =>
    Math.max(0, Math.ceil((expiresAt - (Date.now() + clockOffsetMs)) / 1000));

// Counts down to the server deadline. The client/server clock offset is captured once per server snapshot, so a
// skewed device clock does not shift the countdown. The first value is only computed in the browser, after
// hydration: the server's render and the browser's first render must show the same thing.
export const useExamCountdown = ({ expiresAt, serverTime }: UseExamCountdownInput): UseExamCountdownResult => {
    const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

    useEffect(() => {
        if (expiresAt === null) return undefined;
        const clockOffsetMs = getClockOffsetMs(serverTime);
        const tick = (): void => setRemainingSeconds(getRemainingSeconds(expiresAt, clockOffsetMs));

        tick();
        const intervalId = setInterval(tick, 1000);
        return () => clearInterval(intervalId);
    }, [expiresAt, serverTime]);

    // Without a deadline there is nothing to show, whatever an earlier deadline left behind.
    return { remainingSeconds: expiresAt === null ? null : remainingSeconds };
};
