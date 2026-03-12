import Link from 'next/link';
import { ExamCode } from '@aws-learning-platform/types';
import { fetchExamDomains } from '../../../../lib/content-api';

type DomainPageProps = {
    params: Promise<{ domainId: string }>;
};

const DomainPage = async ({ params }: DomainPageProps) => {
    const { domainId } = await params;
    const data = await fetchExamDomains(ExamCode.DVA_C02);

    const domain = data.domains.find((item) => item.id === domainId);

    if (!domain) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <Link href="/study" className="text-sm text-blue-600 hover:underline">
                    ← Back to study
                </Link>
                <h1 className="mt-3 text-2xl font-semibold">Domain not found</h1>
                <p className="mt-2 text-sm text-gray-600">
                    The requested domain does not exist for this exam.
                </p>
            </main>
        );
    }

    return (
        <main className="mx-auto max-w-4xl p-6">
            <Link href="/study" className="text-sm text-blue-600 hover:underline">
                ← Back to study
            </Link>

            <h1 className="mt-3 text-2xl font-semibold">{domain.title}</h1>

            {domain.topics.length === 0 ? (
                <p className="mt-4 text-sm text-gray-600">No topics available yet.</p>
            ) : (
                <ul className="mt-4 space-y-3">
                    {domain.topics.map((topic) => (
                        <li key={topic.id} className="rounded-lg border p-4">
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
        </main>
    );
};

export default DomainPage;
