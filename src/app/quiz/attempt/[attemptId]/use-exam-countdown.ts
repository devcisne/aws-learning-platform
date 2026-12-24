import { useEffect, useEffectEvent, useState } from 'react';

type UseExamCountdownInput = {
    expiresAt: string | null;
    serverTime: string | null;
    onExpire: () => void;
};

type UseExamCountdownResult = {
    remainingSeconds: number | null;
};

const getClockOffsetMs = (serverTime: string | null): number => (serverTime ? Date.parse(serverTime) - Date.now() : 0);

const getRemainingSeconds = (expiresAt: string | null, clockOffsetMs: number): number | null => {
    if (!expiresAt) {
        return null;
    }
    const remainingMs = Date.parse(expiresAt) - (Date.now() + clockOffsetMs);
    return Math.max(0, Math.ceil(remainingMs / 1000));
};

// Counts down to the server deadline. The client/server clock offset is captured once per
// server snapshot, so a skewed device clock does not shift the countdown.
export const useExamCountdown = ({
    expiresAt,
    serverTime,
    onExpire,
}: UseExamCountdownInput): UseExamCountdownResult => {
    // Always calls the latest `onExpire` without restarting the timer when its identity changes.
    const handleExpire = useEffectEvent(onExpire);

    const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
        getRemainingSeconds(expiresAt, getClockOffsetMs(serverTime)),
    );

    useEffect(() => {
        const clockOffsetMs = getClockOffsetMs(serverTime);
        let hasExpired = false;

        const tick = (): void => {
            const next = getRemainingSeconds(expiresAt, clockOffsetMs);
            setRemainingSeconds(next);
            if (next === 0 && !hasExpired) {
                hasExpired = true;
                handleExpire();
            }
        };

        tick();
        if (!expiresAt) {
            return undefined;
        }

        const intervalId = setInterval(tick, 1000);
        return () => clearInterval(intervalId);
    }, [expiresAt, serverTime]);

    return { remainingSeconds };
};
