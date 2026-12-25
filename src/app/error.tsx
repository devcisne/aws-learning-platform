'use client';

import { useEffect, type JSX } from 'react';
import { BackLink } from '@/components/back-link';
import { STUDY_PATH } from '@/lib/paths';

type ErrorPageProps = {
    // What was thrown. Its message is not shown: in production the browser receives only a generic one for errors
    // from the server, and a message from a client component is not written for the person using the app.
    error: unknown;
    // Asks Next.js to fetch and render the failed part of the page again, which works when the cause was temporary.
    retry: () => void;
};

// Shown when a page fails with an error nothing else handled. The server has already logged it; the same is written
// to the browser console so that a person who reports the problem can show what happened.
const ErrorPage = ({ error, retry }: ErrorPageProps): JSX.Element => {
    useEffect(() => {
        console.error('[app] The page failed to render.', error);
    }, [error]);

    return (
        <main className="app-shell">
            <title>Something went wrong</title>
            <section role="alert" className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">Something went wrong</h1>
                <p className="page-subtitle">
                    This page could not be shown. Try again, and if it keeps failing, go back to the study page.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => retry()} className="btn-primary">
                        Try again
                    </button>
                    <BackLink href={STUDY_PATH} to="study" />
                </div>
            </section>
        </main>
    );
};

export default ErrorPage;
