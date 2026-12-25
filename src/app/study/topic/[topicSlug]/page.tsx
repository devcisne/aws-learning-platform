import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AuthActions } from '@/components/auth-actions';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
import { topicQuizPath } from '@/server/paths';

type TopicPageProps = {
    params: Promise<{ topicSlug: string }>;
};

const TopicPage = async ({ params }: TopicPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const { topicSlug } = await params;
    const topic = getCatalog().topicBySlug(topicSlug);
    if (!topic) notFound();

    if (topic.lessons.length === 0) {
        return (
            <main className="app-shell">
                <div className="mb-3">
                    <AuthActions user={user} />
                </div>
                <Link href="/study" className="text-sm text-blue-600 hover:underline">
                    ← Back to study
                </Link>
                <section className="glass-card mt-3 p-6 md:p-8">
                    <h1 className="page-title">{topic.title}</h1>
                    <p className="page-subtitle">No lessons available yet.</p>
                </section>
            </main>
        );
    }

    return (
        <main className="app-shell">
            <div className="mb-3">
                <AuthActions user={user} />
            </div>
            <Link href="/study" className="text-sm text-blue-600 hover:underline">
                ← Back to study
            </Link>

            <section className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">{topic.title}</h1>

                <Link href={topicQuizPath(topic.slug)} className="btn-primary mt-4">
                    Start quiz for this topic
                </Link>

                <div className="mt-6 space-y-5">
                    {topic.lessons.map((lesson) => (
                        <article
                            key={lesson.slug}
                            className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50"
                        >
                            <h2 className="text-lg font-semibold">{lesson.title}</h2>
                            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{lesson.summary}</p>

                            {/* Shown as plain text until the content change renders Markdown. */}
                            <pre className="mt-4 overflow-x-auto rounded-xl border border-slate-200/70 bg-slate-50/80 p-3 text-sm whitespace-pre-wrap text-slate-800 dark:border-slate-700/70 dark:bg-slate-950/60 dark:text-slate-200">
                                {lesson.body}
                            </pre>

                            <a
                                href={lesson.awsDocsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-3 inline-flex text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
                            >
                                Open AWS docs ↗
                            </a>
                        </article>
                    ))}
                </div>
            </section>
        </main>
    );
};

export default TopicPage;
