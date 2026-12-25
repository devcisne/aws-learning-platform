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

// The one countdown of an exam screen: the display and the polite announcement, in one place so that neither exists
// twice. In the last five minutes the figure is drawn in the warning color; the figure itself is what says how little
// time is left, so the color only adds to it.
export const ExamCountdown = ({ remainingSeconds }: ExamCountdownProps): JSX.Element => {
    const isWarning = remainingSeconds <= WARNING_THRESHOLD_SECONDS;

    return (
        <>
            {/* A timer is not announced as it changes, so the display can tick every second. */}
            <span
                role="timer"
                aria-label="Time remaining"
                className={`font-serif text-2xl leading-none tabular-nums ${isWarning ? 'font-medium text-negative' : ''}`}
                data-warning={isWarning}
            >
                {formatCountdown(remainingSeconds)}
            </span>
            <span role="status" className="sr-only">
                {announcementFor(remainingSeconds)}
            </span>
        </>
    );
};
