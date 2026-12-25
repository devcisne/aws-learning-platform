import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AppShell } from '@/components/app-shell/app-shell';
import { LessonMarkdown } from '@/components/lesson-markdown';
import { studyTopicPath, topicQuizPath } from '@/lib/paths';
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
        <AppShell user={user} currentPath={studyTopicPath(topic.slug)}>
            <h1 className="page-title">{topic.title}</h1>

            {topic.lessons.length === 0 ? (
                <p className="page-subtitle">No lessons available yet.</p>
            ) : (
                <>
                    <Link href={topicQuizPath(topic.slug)} className="btn-primary mt-8">
                        Start quiz for this topic
                    </Link>

                    <div className="mt-12 space-y-12">
                        {topic.lessons.map((lesson) => (
                            <article key={lesson.slug} className="border-t border-line pt-8">
                                <h2 className="text-2xl font-medium">{lesson.title}</h2>
                                <p className="mt-2 text-lg text-muted">{lesson.summary}</p>

                                <LessonMarkdown body={lesson.body} />

                                <a
                                    href={lesson.awsDocsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="link mt-6 inline-block"
                                >
                                    Open AWS docs ↗
                                </a>
                            </article>
                        ))}
                    </div>
                </>
            )}
        </AppShell>
    );
};

export default TopicPage;
