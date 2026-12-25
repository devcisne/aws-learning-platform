import Link from 'next/link';
import { Suspense, use, type JSX } from 'react';
import { AlertBox } from '@/components/alert-box';
import { ShareBar } from '@/components/share-bar';
import { studyDomainPath } from '@/lib/paths';
import type { Catalog } from '@/server/content/catalog';
import type { Progress } from '@/server/progress/types';
import type { Loaded } from './loaded';

type DomainOverviewProps = {
    domains: Catalog['domains'];
    progress: Promise<Loaded<Progress>>;
};

type AccuracyProps = {
    domainSlug: string;
    progress: Promise<Loaded<Progress>>;
};

const NOT_STARTED = 'Not started';

// The figure and bar of one domain, which wait for the progress. When it failed the domain shows no figure, and
// `AccuracyNotice` says why once for all of them.
const Accuracy = ({ domainSlug, progress }: AccuracyProps): JSX.Element | null => {
    const result = use(progress);
    if (!result.ok) return null;

    const performance = result.data.domainPerformance.find((domain) => domain.domainSlug === domainSlug);
    if (!performance || performance.answeredCount === 0) {
        return (
            <>
                <p className="text-muted">{NOT_STARTED}</p>
                <ShareBar percent={0} />
            </>
        );
    }
    return (
        <>
            <p className="text-muted tabular-nums">{performance.accuracyPercent}% correct</p>
            <ShareBar percent={performance.accuracyPercent} />
        </>
    );
};

const AccuracyNotice = ({ progress }: { progress: Promise<Loaded<Progress>> }): JSX.Element | null =>
    use(progress).ok ? null : (
        <div className="mt-4">
            <AlertBox>We could not load your accuracy.</AlertBox>
        </div>
    );

// Every domain and its weight come from the catalog and are there at once. Only the accuracy waits for the progress,
// in a line of the same height as the final one, so nothing moves when it arrives.
export const DomainOverview = ({ domains, progress }: DomainOverviewProps): JSX.Element => (
    <>
        <ul>
            {domains.map((domain) => (
                <li key={domain.slug} className="border-t border-line py-4">
                    <div className="flex items-baseline justify-between gap-4">
                        <h3 className="text-lg font-medium">
                            <Link href={studyDomainPath(domain.slug)} className="link">
                                {domain.title}
                            </Link>
                        </h3>
                        <p className="shrink-0 text-muted tabular-nums">{domain.weightPercent}% of the exam</p>
                    </div>
                    <Suspense
                        fallback={
                            <>
                                <p aria-hidden className="invisible">
                                    {NOT_STARTED}
                                </p>
                                <ShareBar percent={0} />
                            </>
                        }
                    >
                        <Accuracy domainSlug={domain.slug} progress={progress} />
                    </Suspense>
                </li>
            ))}
        </ul>
        {/* The four bars wait for the same read and are silent, so this says it once for all of them. */}
        <Suspense
            fallback={
                <p role="status" className="sr-only">
                    Loading your accuracy...
                </p>
            }
        >
            <AccuracyNotice progress={progress} />
        </Suspense>
    </>
);
