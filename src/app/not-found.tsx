import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';
import { STUDY_PATH } from '@/lib/paths';

export const metadata: Metadata = { title: 'Page not found' };

// For an address that is no page at all. It asks nothing of the session and shows nothing of the app: a visitor who is
// signed out sees the same as anyone, so it cannot be used to tell which addresses exist behind the login.
const NotFound = (): JSX.Element => (
    <main className="bare-page">
        <h1 className="page-title">Page not found</h1>
        <p className="page-subtitle">There is nothing at this address.</p>
        <p className="mt-8">
            <Link href={STUDY_PATH} className="link">
                Go to the overview
            </Link>
        </p>
    </main>
);

export default NotFound;
