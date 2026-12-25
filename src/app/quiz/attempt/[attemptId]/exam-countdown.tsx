import clsx from 'clsx';
import type { JSX } from 'react';

const WARNING_THRESHOLD_SECONDS = 5 * 60;
const LAST_MINUTE_SECONDS = 60;

type ExamCountdownProps = {
    remainingSeconds: number;
};

export const formatCountdown = (totalSeconds: number): string => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return [hours, minutes, seconds]
        .map((part, index) => (index === 0 ? String(part) : String(part).padStart(2, '0')))
        .join(':');
};

// What a screen reader is told, and only when it changes: at five minutes and at one minute, not every second.
const announcementFor = (remainingSeconds: number): string => {
    if (remainingSeconds === 0) return 'Time is up.';
    if (remainingSeconds <= LAST_MINUTE_SECONDS) return 'Less than 1 minute remaining.';
    if (remainingSeconds <= WARNING_THRESHOLD_SECONDS) return 'Less than 5 minutes remaining.';
    return '';
};

export const ExamCountdown = ({ remainingSeconds }: ExamCountdownProps): JSX.Element => {
    const isWarning = remainingSeconds <= WARNING_THRESHOLD_SECONDS;

    return (
        <>
            {/* A timer is not announced as it changes, so the display can tick every second. */}
            <p
                role="timer"
                aria-label="Time remaining"
                className={clsx(
                    'inline-flex rounded-full border px-3 py-1 font-mono text-sm font-semibold tabular-nums',
                    isWarning
                        ? 'border-red-300/70 bg-red-50/70 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300'
                        : 'border-slate-200/80 bg-white/80 text-slate-700 dark:border-slate-700/70 dark:bg-slate-900/50 dark:text-slate-200',
                )}
                data-warning={isWarning}
            >
                ⏱ {formatCountdown(remainingSeconds)}
            </p>
            <p role="status" className="sr-only">
                {announcementFor(remainingSeconds)}
            </p>
        </>
    );
};
