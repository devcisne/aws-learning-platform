import type { Metadata } from 'next';
import type { JSX } from 'react';
import { BackLink } from '@/components/back-link';
import { STUDY_PATH } from '@/lib/paths';

export const metadata: Metadata = { title: 'Domain not found' };

const DomainNotFound = (): JSX.Element => (
    <main className="app-shell">
        <BackLink href={STUDY_PATH} to="study" />
        <section className="glass-card mt-3 p-6 md:p-8">
            <h1 className="page-title">Domain not found</h1>
            <p className="page-subtitle">The requested domain does not exist for this exam.</p>
        </section>
    </main>
);

export default DomainNotFound;
