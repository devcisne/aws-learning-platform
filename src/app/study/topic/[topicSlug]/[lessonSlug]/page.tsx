import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AppShell } from '@/components/app-shell/app-shell';
import { BackLink } from '@/components/back-link';
import { LessonMarkdown } from '@/components/lesson-markdown';
import { studyLessonPath, studyTopicPath, topicQuizPath } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';
import type { Catalog } from '@/server/content/catalog';
import { getCatalog } from '@/server/content/current-catalog';

type LessonPageProps = {
    params: Promise<{ topicSlug: string; lessonSlug: string }>;
};

type Topic = NonNullable<ReturnType<Catalog['topicBySlug']>>;
type Lesson = Topic['lessons'][number];

type FoundLesson = {
    topic: Topic;
    lesson: Lesson;
    position: number;
    previous: Lesson | undefined;
    next: Lesson | undefined;
};

const findLesson = (topicSlug: string, lessonSlug: string): FoundLesson | undefined => {
    const topic = getCatalog().topicBySlug(topicSlug);
    if (!topic) return undefined;
    const index = topic.lessons.findIndex((candidate) => candidate.slug === lessonSlug);
    const lesson = topic.lessons[index];
    if (!lesson) return undefined;
    return { topic, lesson, position: index + 1, previous: topic.lessons[index - 1], next: topic.lessons[index + 1] };
};

// The catalog is public content, so the title can be read before the session is checked.
export const generateMetadata = async ({ params }: LessonPageProps): Promise<Metadata> => {
    const { topicSlug, lessonSlug } = await params;
    return { title: findLesson(topicSlug, lessonSlug)?.lesson.title ?? 'Lesson not found' };
};

const LessonPage = async ({ params }: LessonPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const { topicSlug, lessonSlug } = await params;
    const found = findLesson(topicSlug, lessonSlug);
    if (!found) notFound();
    const { topic, lesson, position, previous, next } = found;

    return (
        <AppShell user={user} currentPath={studyTopicPath(topic.slug)}>
            <BackLink href={studyTopicPath(topic.slug)} to={topic.title} />
            <p className="mt-8 text-muted tabular-nums">
                Lesson {position} of {topic.lessons.length}
            </p>
            <h1 className="page-title mt-2">{lesson.title}</h1>
            <p className="page-subtitle">{lesson.summary}</p>

            <LessonMarkdown body={lesson.body} />

            <a href={lesson.awsDocsUrl} target="_blank" rel="noopener noreferrer" className="link mt-6 inline-block">
                Open AWS docs ↗
            </a>

            <nav
                aria-label="Lessons in this topic"
                className="mt-12 flex flex-wrap items-center gap-4 border-t border-line pt-8"
            >
                {previous && (
                    <Link href={studyLessonPath(topic.slug, previous.slug)} className="btn-secondary">
                        Previous: {previous.title}
                    </Link>
                )}
                {next ? (
                    <Link href={studyLessonPath(topic.slug, next.slug)} className="btn-primary ml-auto">
                        Next: {next.title}
                    </Link>
                ) : (
                    <Link href={topicQuizPath(topic.slug)} className="btn-primary ml-auto">
                        Start quiz for this topic
                    </Link>
                )}
            </nav>
        </AppShell>
    );
};

export default LessonPage;
