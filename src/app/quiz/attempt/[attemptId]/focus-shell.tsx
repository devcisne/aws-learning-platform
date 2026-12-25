import Link from 'next/link';
import type { JSX, ReactNode } from 'react';
import { QUIZ_START_PATH } from '@/lib/paths';

type FocusShellProps = {
    appName: string;
    modeLabel: string;
    actionBar: ReactNode;
    children: ReactNode;
};

// No sidebar, so nothing else competes for attention. Leaving loses nothing: the attempt stays open and what was
// submitted is stored.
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
