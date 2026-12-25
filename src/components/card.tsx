import type { JSX, ReactNode } from 'react';

type CardProps = {
    as?: 'section' | 'article' | 'div';
    className?: string;
    children: ReactNode;
};

// A panel inside a page: one question, one lesson, one list of results.
export const Card = ({ as: Element = 'section', className = '', children }: CardProps): JSX.Element => (
    <Element
        className={`rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50 ${className}`.trim()}
    >
        {children}
    </Element>
);
