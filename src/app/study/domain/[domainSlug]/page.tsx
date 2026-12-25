import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AuthActions } from '@/components/auth-actions';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
import { studyTopicPath } from '@/server/paths';

type DomainPageProps = {
    params: Promise<{ domainSlug: string }>;
};

const DomainPage = async ({ params }: DomainPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const { domainSlug } = await params;
    const domain = getCatalog().domains.find((candidate) => candidate.slug === domainSlug);
    if (!domain) notFound();

    return (
        <main className="app-shell">
            <div className="mb-3">
                <AuthActions user={user} />
            </div>
            <Link href="/study" className="text-sm text-blue-600 hover:underline">
                ← Back to study
            </Link>

            <section className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">{domain.title}</h1>

                {domain.topics.length === 0 ? (
                    <p className="page-subtitle">No topics available yet.</p>
                ) : (
                    <ul className="mt-5 space-y-3">
                        {domain.topics.map((topic, index) => (
                            <li
                                key={topic.slug}
                                className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50"
                            >
                                <Link
                                    href={studyTopicPath(topic.slug)}
                                    className="inline-flex items-center gap-2 text-blue-700 hover:underline dark:text-blue-300"
                                >
                                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                                        {domain.sortOrder}.{index + 1}
                                    </span>
                                    {topic.title}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </main>
    );
};

export default DomainPage;
