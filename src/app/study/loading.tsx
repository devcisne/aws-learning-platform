import type { JSX } from 'react';

const StudyLoading = (): JSX.Element => {
    return (
        <main className="app-shell">
            <section className="glass-card p-6 md:p-8">
                <h1 className="page-title">Loading study content...</h1>
                <p className="page-subtitle">Fetching exam domains and topics.</p>
            </section>
        </main>
    );
};

export default StudyLoading;
