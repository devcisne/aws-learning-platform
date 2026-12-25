import type { JSX, ReactNode } from 'react';

type StatCardProps = {
    label: string;
    className?: string;
    children: ReactNode;
};

// One figure under its label, for a <dl>. No box around it: the grid and the spacing group it. The cards of a row are
// as tall as the tallest, and the figure sits at the bottom, so figures line up even when one label wraps.
export const StatCard = ({ label, className = '', children }: StatCardProps): JSX.Element => (
    <div className={`flex flex-col justify-between ${className}`}>
        <dt className="text-muted">{label}</dt>
        <dd className="mt-1">{children}</dd>
    </div>
);
