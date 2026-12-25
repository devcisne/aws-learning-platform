import Link from 'next/link';
import type { JSX } from 'react';

const DomainNotFound = (): JSX.Element => (
    <main className="app-shell">
        <Link href="/study" className="text-sm text-blue-600 hover:underline">
            ← Back to study
        </Link>
        <section className="glass-card mt-3 p-6 md:p-8">
            <h1 className="page-title">Domain not found</h1>
            <p className="page-subtitle">The requested domain does not exist for this exam.</p>
        </section>
    </main>
);

export default DomainNotFound;
