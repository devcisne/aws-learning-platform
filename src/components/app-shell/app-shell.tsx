import { cookies } from 'next/headers';
import type { JSX, ReactNode } from 'react';
import { formatExamCode } from '@/lib/exam-code';
import { parseSidebarPreference, SIDEBAR_COOKIE } from '@/lib/sidebar-preference';
import type { AuthUser } from '@/server/auth/types';
import { getCatalog } from '@/server/content/current-catalog';
import { topicAccuracies } from '@/server/progress/topic-accuracies';
import { quizDeps } from '@/server/quiz/quiz-deps';
import { SidebarFrame } from './sidebar-frame';
import { SidebarNav } from './sidebar-nav';

type AppShellProps = {
    // The signed-in user, from the page, which has already required a session.
    user: AuthUser;
    // The path of the page, to mark it in the sidebar. Leave it out for a page that is not one of its links.
    currentPath?: string;
    children: ReactNode;
};

const MAIN_CONTENT_ID = 'main-content';

// A failure costs the numbers and nothing else: it is logged here, and the promise never rejects.
const loadTopicAccuracies = async (userId: string): Promise<ReadonlyMap<string, number>> => {
    try {
        return await topicAccuracies(quizDeps(), userId);
    } catch (error) {
        console.error('[sidebar] Topic accuracy could not be computed; the sidebar shows none.', error);
        return new Map();
    }
};

// The sidebar and the place for the content, rendered by each page after it checked the session (design §3, not a
// layout). The cookie is read here for the first HTML and again in the browser (see sidebar-store).
export const AppShell = async ({ user, currentPath, children }: AppShellProps): Promise<JSX.Element> => {
    const preference = parseSidebarPreference((await cookies()).get(SIDEBAR_COOKIE)?.value);
    const { exam, domains } = getCatalog();
    // Not awaited: the links are sent first and the numbers follow.
    const accuracies = loadTopicAccuracies(user.id);

    return (
        <div className="min-h-screen lg:flex">
            <a
                href={`#${MAIN_CONTENT_ID}`}
                className="sr-only focus:not-sr-only focus:fixed focus:left-16 focus:top-3 focus:z-30 focus:rounded-lg focus:border focus:border-control focus:bg-panel focus:px-4 focus:py-2 focus:font-medium"
            >
                Skip to main content
            </a>
            {/* Keyed by the page, so the phone menu is closed again on the next one. */}
            <SidebarFrame key={currentPath} hiddenOnServer={preference.hidden}>
                <SidebarNav
                    user={user}
                    title={`${formatExamCode(exam.code)} Study`}
                    domains={domains}
                    currentPath={currentPath}
                    foldedDomains={preference.folded}
                    accuracies={accuracies}
                />
            </SidebarFrame>
            <main id={MAIN_CONTENT_ID} tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
                <div className="mx-auto w-full max-w-[43.75rem] px-6 py-8 lg:py-16">{children}</div>
            </main>
        </div>
    );
};
