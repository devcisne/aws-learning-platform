import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { Card } from '@/components/card';
import { PageFrame } from '@/components/page-frame';
import { STUDY_PATH, topicQuizPath } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';

type TopicPageProps = {
    params: Promise<{ topicSlug: string }>;
};

// The catalog is public content, so the title can be read before the session is checked.
export const generateMetadata = async ({ params }: TopicPageProps): Promise<Metadata> => {
    const { topicSlug } = await params;
    return { title: getCatalog().topicBySlug(topicSlug)?.title ?? 'Topic not found' };
};

const TopicPage = async ({ params }: TopicPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const { topicSlug } = await params;
    const topic = getCatalog().topicBySlug(topicSlug);
    if (!topic) notFound();

    return (
        <PageFrame user={user} back={{ href: STUDY_PATH, to: 'study' }}>
            <h1 className="page-title">{topic.title}</h1>

            {topic.lessons.length === 0 ? (
                <p className="page-subtitle">No lessons available yet.</p>
            ) : (
                <>
                    <Link href={topicQuizPath(topic.slug)} className="btn-primary mt-4">
                        Start quiz for this topic
                    </Link>

                    <div className="mt-6 space-y-5">
                        {topic.lessons.map((lesson) => (
                            <Card key={lesson.slug} as="article">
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
                            </Card>
                        ))}
                    </div>
                </>
            )}
        </PageFrame>
    );
};

export default TopicPage;
