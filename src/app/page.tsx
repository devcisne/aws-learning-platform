import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';
import { PageFrame } from '@/components/page-frame';
import { QUIZ_START_PATH, STUDY_PATH } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';

// The home page keeps the title of the layout.
export const metadata: Metadata = { title: { absolute: 'AWS Learning Platform' } };

const Home = async (): Promise<JSX.Element> => {
    const user = await requireUser();

    return (
        <PageFrame user={user} centered>
            <h1 className="page-title">AWS Learning Platform</h1>
            <p className="page-subtitle max-w-2xl">
                Study smarter for AWS certifications with structured domains, curated topics, and hands-on quiz flows
                that reinforce retention.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
                <Link href={STUDY_PATH} className="btn-primary">
                    Go to Study
                </Link>
                <Link href={QUIZ_START_PATH} className="btn-secondary">
                    Start Quiz
                </Link>
            </div>
        </PageFrame>
    );
};

export default Home;
