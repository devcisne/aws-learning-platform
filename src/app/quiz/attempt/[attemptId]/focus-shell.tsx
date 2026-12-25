import Link from 'next/link';
import type { JSX, ReactNode } from 'react';
import { QUIZ_START_PATH } from '@/lib/paths';

type FocusShellProps = {
    appName: string;
    // The kind of quiz and how far along it is, so the person always knows what this is.
    modeLabel: string;
    // The action bar, which sits below the column and sticks to the window's bottom edge.
    actionBar: ReactNode;
    children: ReactNode;
};

// The page of a running practice quiz: a thin header and one column, with nothing else to look at. There is no
// sidebar and no user name; the way out is "Leave quiz". The attempt stays open, and what was submitted is stored, so
// nothing is lost by leaving.
export const FocusShell = ({ appName, modeLabel, actionBar, children }: FocusShellProps): JSX.Element => (
    <div className="flex min-h-screen flex-col">
        <header className="border-b border-line">
            <div className="mx-auto flex w-full max-w-[43.75rem] items-center justify-between gap-4 px-6 py-4">
                <p className="font-semibold">{appName}</p>
                <div className="flex items-center gap-5">
                    <p className="text-muted">{modeLabel}</p>
                    <Link href={QUIZ_START_PATH} className="link text-muted hover:text-ink">
                        Leave quiz
                    </Link>
                </div>
            </div>
        </header>
        <main className="mx-auto w-full max-w-[43.75rem] flex-1 px-6 py-10">{children}</main>
        {actionBar}
    </div>
);
