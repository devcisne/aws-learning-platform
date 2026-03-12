import Link from 'next/link';
import { fetchTopicLessons } from '../../../../lib/content-api';

type TopicPageProps = {
    params: Promise<{ topicId: string }>;
};

const TopicPage = async ({ params }: TopicPageProps) => {
    const { topicId } = await params;
    const data = await fetchTopicLessons(topicId);

    if (data.lessons.length === 0) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <Link href="/study" className="text-sm text-blue-600 hover:underline">
                    ← Back to study
                </Link>
                <h1 className="mt-3 text-2xl font-semibold">{data.topic.title}</h1>
                <p className="mt-4 text-sm text-gray-600">No lessons available yet.</p>
            </main>
        );
    }

    return (
        <main className="mx-auto max-w-4xl p-6">
            <Link href="/study" className="text-sm text-blue-600 hover:underline">
                ← Back to study
            </Link>

            <h1 className="mt-3 text-2xl font-semibold">{data.topic.title}</h1>

            <Link
                href={`/quiz/start?topicId=${data.topic.id}`}
                className="mt-3 inline-block rounded bg-black px-4 py-2 text-sm text-white hover:bg-gray-800"
            >
                Start quiz for this topic
            </Link>

            <div className="mt-6 space-y-6">
                {data.lessons.map((lesson) => (
                    <article key={lesson.id} className="rounded-lg border p-4">
                        <h2 className="text-lg font-medium">{lesson.title}</h2>
                        {lesson.summary ? (
                            <p className="mt-2 text-sm text-gray-700">{lesson.summary}</p>
                        ) : null}

                        <pre className="mt-4 overflow-x-auto rounded bg-gray-50 p-3 text-sm whitespace-pre-wrap">
                            {lesson.contentMarkdown}
                        </pre>

                        {lesson.awsDocsUrl ? (
                            <a
                                href={lesson.awsDocsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-3 inline-block text-sm text-blue-600 hover:underline"
                            >
                                Open AWS docs ↗
                            </a>
                        ) : null}
                    </article>
                ))}
            </div>
        </main>
    );
};

export default TopicPage;
