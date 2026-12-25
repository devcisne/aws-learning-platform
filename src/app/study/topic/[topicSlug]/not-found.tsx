import Link from 'next/link';
import type { JSX } from 'react';

const TopicNotFound = (): JSX.Element => (
    <main className="app-shell">
        <Link href="/study" className="text-sm text-blue-600 hover:underline">
            ← Back to study
        </Link>
        <section className="glass-card mt-3 p-6 md:p-8">
            <h1 className="page-title">Topic not found</h1>
            <p className="page-subtitle">The requested topic does not exist for this exam.</p>
        </section>
    </main>
);

export default TopicNotFound;
