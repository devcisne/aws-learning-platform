import Link from 'next/link';
import type { JSX } from 'react';

const QuizAttemptNotFound = (): JSX.Element => (
    <main className="app-shell">
        <div className="glass-card p-6 md:p-8">
            <h1 className="page-title">Quiz attempt not found</h1>
            <p className="page-subtitle">There is no quiz attempt at this address, or it is not yours.</p>
            <Link href="/quiz/start" className="mt-3 inline-block text-sm text-blue-600 hover:underline">
                Start a new quiz →
            </Link>
        </div>
    </main>
);

export default QuizAttemptNotFound;
