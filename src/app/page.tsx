import Link from 'next/link';
import type { JSX } from 'react';
import { AuthActions } from '@/components/auth-actions';
import { requireUser } from '@/server/auth/request-session';

const Home = async (): Promise<JSX.Element> => {
    const user = await requireUser();

    return (
        <main className="app-shell flex min-h-screen flex-col justify-center gap-6">
            <div className="glass-card p-6 md:p-8">
                <AuthActions user={user} />
                <h1 className="page-title mt-4">AWS Learning Platform</h1>
                <p className="page-subtitle max-w-2xl">
                    Study smarter for AWS certifications with structured domains, curated topics, and hands-on quiz
                    flows that reinforce retention.
                </p>

                <div className="mt-6 flex flex-wrap gap-3">
                    <Link href="/study" className="btn-primary">
                        Go to Study
                    </Link>
                    <Link href="/quiz/start" className="btn-secondary">
                        Start Quiz
                    </Link>
                </div>
            </div>
        </main>
    );
};

export default Home;
