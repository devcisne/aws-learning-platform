import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';
import { QUIZ_START_PATH } from '@/lib/paths';

export const metadata: Metadata = { title: 'Quiz attempt not found' };

const QuizAttemptNotFound = (): JSX.Element => (
    <main className="app-shell">
        <div className="glass-card p-6 md:p-8">
            <h1 className="page-title">Quiz attempt not found</h1>
            <p className="page-subtitle">There is no quiz attempt at this address, or it is not yours.</p>
            <Link
                href={QUIZ_START_PATH}
                className="mt-3 inline-block text-sm text-blue-700 hover:underline dark:text-blue-300"
            >
                Start a new quiz →
            </Link>
        </div>
    </main>
);

export default QuizAttemptNotFound;
