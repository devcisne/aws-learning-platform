import Link from 'next/link';
import type { JSX } from 'react';
import { attemptPath } from '@/lib/paths';
import type { RecentAttempt } from '@/server/progress/types';
import { LocalTime } from './local-time';

// A completed attempt in a list, linking to its summary. Shared by the overview and the progress page.
export const AttemptRow = ({ attempt }: { attempt: RecentAttempt }): JSX.Element => (
    <li className="border-t border-line py-4">
        <p className="font-medium">
            <Link href={attemptPath(attempt.attemptId)} className="link capitalize">
                {attempt.mode} · {attempt.correctCount}/{attempt.totalQuestions} · {attempt.scorePercent}%
                <span className="sr-only"> (view summary)</span>
            </Link>
        </p>
        <p className="text-sm text-muted">
            Finished <LocalTime at={attempt.finishedAt} />
        </p>
    </li>
);
