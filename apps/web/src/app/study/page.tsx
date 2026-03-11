import Link from 'next/link';
import { ExamCode } from '@aws-learning-platform/types';
import { fetchExamDomains } from '../../lib/content-api';

export default async function StudyPage() {
    const data = await fetchExamDomains(ExamCode.DVA_C02);

    if (data.domains.length === 0) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <h1 className="text-2xl font-semibold">Study</h1>
                <p className="mt-4 text-sm text-gray-600">No domains available yet.</p>
            </main>
        );
    }

    return (
        <main className="mx-auto max-w-4xl p-6">
            <h1 className="text-2xl font-semibold">{data.exam.title}</h1>
            <p className="mt-1 text-sm text-gray-600">Exam code: {data.exam.code}</p>

            <div className="mt-6 space-y-6">
                {data.domains.map((domain) => (
                    <section key={domain.id} className="rounded-lg border p-4">
                        <h2 className="text-lg font-medium">
                            {domain.sortOrder}. {domain.title}
                        </h2>

                        {domain.topics.length === 0 ? (
                            <p className="mt-2 text-sm text-gray-600">No topics yet.</p>
                        ) : (
                            <ul className="mt-3 space-y-2">
                                {domain.topics.map((topic) => (
                                    <li key={topic.id}>
                                        <Link
                                            href={`/study/topic/${topic.id}`}
                                            className="text-blue-600 hover:underline"
                                        >
                                            {domain.sortOrder}.{topic.sortOrder} {topic.title}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                ))}
            </div>
        </main>
    );
}
