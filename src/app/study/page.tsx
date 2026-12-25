import Link from 'next/link';
import type { JSX } from 'react';
import { AuthActions } from '@/components/auth-actions';
import { ProgressPanel } from '@/components/progress-panel';
import { RecommendationsPanel } from '@/components/recommendations-panel';
import { StreamedPanel } from '@/components/streamed-panel';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
import { studyDomainPath, studyTopicPath } from '@/server/paths';

// How many recent attempts the overview shows. The full list is on /progress.
const OVERVIEW_RECENT_LIMIT = 5;

const StudyPage = async (): Promise<JSX.Element> => {
    // The session is checked before anything is rendered or streamed, so a visitor without one gets a real redirect.
    const user = await requireUser();
    const { exam, domains } = getCatalog();

    if (domains.length === 0) {
        return (
            <main className="app-shell">
                <AuthActions user={user} />
                <section className="glass-card mt-4 p-6 md:p-8">
                    <h1 className="page-title">Study</h1>
                    <p className="page-subtitle">No domains available yet.</p>
                </section>
            </main>
        );
    }

    return (
        <main className="app-shell">
            <AuthActions user={user} />
            <section className="glass-card mt-4 p-6 md:p-8">
                <h1 className="page-title">{exam.title}</h1>
                <p className="page-subtitle">Exam code: {exam.code}</p>
                <Link
                    href="/progress"
                    className="mt-3 inline-flex rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
                >
                    Open full progress dashboard →
                </Link>

                <div className="mt-6">
                    <StreamedPanel what="your progress" loadingLabel="Loading your progress...">
                        <ProgressPanel userId={user.id} filters={{ recentLimit: OVERVIEW_RECENT_LIMIT }} />
                    </StreamedPanel>
                </div>
                <div className="mt-6">
                    <StreamedPanel what="your recommendations" loadingLabel="Loading recommendations...">
                        <RecommendationsPanel userId={user.id} />
                    </StreamedPanel>
                </div>

                <div className="mt-6 space-y-4">
                    {domains.map((domain) => (
                        <section
                            key={domain.slug}
                            className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50"
                        >
                            <h2 className="text-lg font-semibold">
                                {domain.sortOrder}. {domain.title}
                            </h2>
                            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                                {domain.topics.length} topic{domain.topics.length === 1 ? '' : 's'}
                            </p>
                            <ul className="mt-2 space-y-1 text-sm">
                                {domain.topics.map((topic) => (
                                    <li key={topic.slug}>
                                        <Link
                                            href={studyTopicPath(topic.slug)}
                                            className="text-blue-700 hover:underline dark:text-blue-300"
                                        >
                                            {topic.title}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                            <Link
                                href={studyDomainPath(domain.slug)}
                                className="mt-3 inline-flex rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
                            >
                                Browse topics →
                            </Link>
                        </section>
                    ))}
                </div>
            </section>
        </main>
    );
};

export default StudyPage;
