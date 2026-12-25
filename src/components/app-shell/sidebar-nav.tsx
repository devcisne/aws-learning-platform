import { Suspense, type JSX } from 'react';
import { logOut } from '@/app/auth/actions';
import { PROGRESS_PATH, QUIZ_START_PATH, STUDY_PATH, studyTopicPath } from '@/lib/paths';
import type { AuthUser } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { DomainGroup } from './domain-group';
import { SidebarLink } from './sidebar-link';
import { TopicAccuracy } from './topic-accuracy';

type SidebarNavProps = {
    user: AuthUser;
    title: string;
    domains: Catalog['domains'];
    currentPath: string | undefined;
    foldedDomains: readonly string[];
    accuracies: Promise<ReadonlyMap<string, number>>;
};

const MAIN_LINKS = [
    { href: STUDY_PATH, label: 'Overview' },
    { href: QUIZ_START_PATH, label: 'Quizzes and exams' },
    { href: PROGRESS_PATH, label: 'Progress' },
] as const;

export const SidebarNav = ({
    user,
    title,
    domains,
    currentPath,
    foldedDomains,
    accuracies,
}: SidebarNavProps): JSX.Element => (
    <nav aria-label="Study navigation" className="flex h-full flex-col px-4 pt-4 pb-6 lg:pt-3">
        {/* The toggle sits over this corner, so the title moves aside. Only the list below scrolls, so the toggle never
            covers a link. */}
        <p className="hidden h-10 shrink-0 items-center font-semibold lg:flex lg:pl-11">{title}</p>

        {/* The padding and the negative margin keep the scrolling box from clipping the focus ring of a link. */}
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 lg:mt-3">
            <SidebarList
                user={user}
                domains={domains}
                currentPath={currentPath}
                foldedDomains={foldedDomains}
                accuracies={accuracies}
            />
        </div>
    </nav>
);

const SidebarList = ({
    user,
    domains,
    currentPath,
    foldedDomains,
    accuracies,
}: Omit<SidebarNavProps, 'title'>): JSX.Element => (
    <div className="flex min-h-full flex-col">
        <ul>
            {MAIN_LINKS.map(({ href, label }) => (
                <li key={href}>
                    <SidebarLink href={href} current={href === currentPath}>
                        {label}
                    </SidebarLink>
                </li>
            ))}
        </ul>

        <div className="mt-5 space-y-3">
            {domains.map((domain) => {
                return (
                    <DomainGroup
                        key={domain.slug}
                        slug={domain.slug}
                        title={domain.title}
                        foldedOnServer={foldedDomains.includes(domain.slug)}
                        holdsCurrentTopic={domain.topics.some((topic) => studyTopicPath(topic.slug) === currentPath)}
                    >
                        {domain.topics.length === 0 ? (
                            <p className="px-2.5 py-1 text-sm text-muted">No topics yet</p>
                        ) : (
                            <ul>
                                {domain.topics.map((topic) => (
                                    <li key={topic.slug}>
                                        <SidebarLink
                                            href={studyTopicPath(topic.slug)}
                                            current={studyTopicPath(topic.slug) === currentPath}
                                            aside={
                                                // A fixed width, so the links do not move when the numbers arrive.
                                                <span className="w-12 shrink-0 text-right tabular-nums text-muted">
                                                    <Suspense fallback={null}>
                                                        <TopicAccuracy topicSlug={topic.slug} accuracies={accuracies} />
                                                    </Suspense>
                                                </span>
                                            }
                                        >
                                            {topic.title}
                                        </SidebarLink>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </DomainGroup>
                );
            })}
        </div>

        <div className="mt-auto pt-8">
            <p className="px-2.5 font-medium">{user.name}</p>
            {/* A form that posts to a Server Action, so logging out works without a script. */}
            <form action={logOut}>
                <button
                    type="submit"
                    className="rounded-lg px-2.5 py-1.5 text-[0.9375rem] text-muted underline hover:bg-soft hover:text-ink"
                >
                    Log out
                </button>
            </form>
        </div>
    </div>
);
