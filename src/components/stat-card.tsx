import type { JSX, ReactNode } from 'react';

type StatCardProps = {
    label: string;
    className?: string;
    children: ReactNode;
};

// One figure under its label.
export const StatCard = ({ label, className = '', children }: StatCardProps): JSX.Element => (
    <article
        className={`rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50 ${className}`.trim()}
    >
        <p className="text-xs font-medium tracking-wide text-slate-600 uppercase dark:text-slate-400">{label}</p>
        {children}
    </article>
);
