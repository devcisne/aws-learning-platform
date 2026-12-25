import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { Card } from '@/components/card';
import { PageFrame } from '@/components/page-frame';
import { STUDY_PATH, studyTopicPath } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';
import type { Catalog } from '@/server/content/catalog';
import { getCatalog } from '@/server/content/current-catalog';

type DomainPageProps = {
    params: Promise<{ domainSlug: string }>;
};

const findDomain = (slug: string): Catalog['domains'][number] | undefined =>
    getCatalog().domains.find((candidate) => candidate.slug === slug);

// The catalog is public content, so the title can be read before the session is checked.
export const generateMetadata = async ({ params }: DomainPageProps): Promise<Metadata> => {
    const { domainSlug } = await params;
    return { title: findDomain(domainSlug)?.title ?? 'Domain not found' };
};

const DomainPage = async ({ params }: DomainPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const { domainSlug } = await params;
    const domain = findDomain(domainSlug);
    if (!domain) notFound();

    return (
        <PageFrame user={user} back={{ href: STUDY_PATH, to: 'study' }}>
            <h1 className="page-title">{domain.title}</h1>

            {domain.topics.length === 0 ? (
                <p className="page-subtitle">No topics available yet.</p>
            ) : (
                <ul className="mt-5 space-y-3">
                    {domain.topics.map((topic, index) => (
                        <li key={topic.slug}>
                            <Card as="div">
                                <Link
                                    href={studyTopicPath(topic.slug)}
                                    className="inline-flex items-center gap-2 text-blue-700 hover:underline dark:text-blue-300"
                                >
                                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                                        {domain.sortOrder}.{index + 1}
                                    </span>
                                    {topic.title}
                                </Link>
                            </Card>
                        </li>
                    ))}
                </ul>
            )}
        </PageFrame>
    );
};

export default DomainPage;
