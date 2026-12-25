import type { ComponentProps, JSX } from 'react';

export type BadgeTone = 'neutral' | 'positive' | 'negative' | 'warning' | 'info';

// Each tone is a text and background pair that keeps 4.5:1 in light and dark. Meaning is also carried by the words (and
// by the row, where a badge sits in one), never by the tone alone.
const TONE_CLASSES: Record<BadgeTone, string> = {
    neutral:
        'border-slate-200/80 bg-slate-100 text-slate-700 dark:border-slate-700/70 dark:bg-slate-700/40 dark:text-slate-200',
    positive:
        'border-emerald-200/70 bg-emerald-100 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200',
    negative: 'border-red-200/70 bg-red-100 text-red-800 dark:border-red-500/30 dark:bg-red-500/20 dark:text-red-200',
    warning:
        'border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200',
    info: 'border-blue-200/70 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200',
};

type BadgeProps = ComponentProps<'span'> & {
    tone?: BadgeTone;
};

// A short label in a pill. It never breaks across lines: a narrow layout moves the whole badge, so its background is
// never split in two. Anything longer than a few words is not a badge.
export const Badge = ({ tone = 'neutral', className = '', children, ...rest }: BadgeProps): JSX.Element => (
    <span
        {...rest}
        className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
        {children}
    </span>
);
