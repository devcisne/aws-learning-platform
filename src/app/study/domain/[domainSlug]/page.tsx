import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AppShell } from '@/components/app-shell/app-shell';
import { studyTopicPath } from '@/lib/paths';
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
        <AppShell user={user}>
            <h1 className="page-title">{domain.title}</h1>
            <p className="page-subtitle tabular-nums">{domain.weightPercent}% of the exam</p>

            {domain.topics.length === 0 ? (
                <p className="mt-10 text-muted">No topics available yet.</p>
            ) : (
                <ul className="mt-10">
                    {domain.topics.map((topic, index) => (
                        <li key={topic.slug} className="border-t border-line py-4 text-lg">
                            {/* One link for the whole row; only the title is underlined, as the number is a label. */}
                            <Link href={studyTopicPath(topic.slug)} className="flex gap-4">
                                <span className="text-muted tabular-nums">
                                    {domain.sortOrder}.{index + 1}
                                </span>
                                <span className="link">{topic.title}</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </AppShell>
    );
};

export default DomainPage;
