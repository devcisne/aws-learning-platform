import Link from 'next/link';
import type { JSX } from 'react';
import { ExamCode } from '@/types/exam';
import { requireUser } from '@/server/auth/request-session';
import { fetchExamDomains } from '../../../../lib/content-api';

type DomainPageProps = {
    params: Promise<{ domainId: string }>;
};

const DomainPage = async ({ params }: DomainPageProps): Promise<JSX.Element> => {
    await requireUser();
    const { domainId } = await params;
    const data = await fetchExamDomains(ExamCode.DVA_C02);

    const domain = data.domains.find((item) => item.id === domainId);

    if (!domain) {
        return (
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
    }

    return (
        <main className="app-shell">
            <Link href="/study" className="text-sm text-blue-600 hover:underline">
                ← Back to study
            </Link>

            <section className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">{domain.title}</h1>

                {domain.topics.length === 0 ? (
                    <p className="page-subtitle">No topics available yet.</p>
                ) : (
                    <ul className="mt-5 space-y-3">
                        {domain.topics.map((topic) => (
                            <li
                                key={topic.id}
                                className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50"
                            >
                                <Link
                                    href={`/study/topic/${topic.id}`}
                                    className="inline-flex items-center gap-2 text-blue-700 hover:underline dark:text-blue-300"
                                >
                                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                                        {domain.sortOrder}.{topic.sortOrder}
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
