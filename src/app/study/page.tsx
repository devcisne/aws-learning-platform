import type { Metadata } from 'next';
import { Suspense, type JSX } from 'react';
import { AppShell } from '@/components/app-shell/app-shell';
import { DomainOverview } from '@/components/overview/domain-overview';
import { load } from '@/components/overview/loaded';
import { NextStep } from '@/components/overview/next-step';
import { RecentAttempts } from '@/components/overview/recent-attempts';
import { PanelLoading } from '@/components/panel-loading';
import { formatExamCode } from '@/lib/exam-code';
import { STUDY_PATH } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
import { getProgress } from '@/server/progress/progress';
import { getRecommendations } from '@/server/progress/recommendations';
import { quizDeps } from '@/server/quiz/quiz-deps';

export const metadata: Metadata = { title: 'Study' };

// How many recent attempts the overview shows. The full list is on /progress.
const OVERVIEW_RECENT_LIMIT = 5;

const StudyPage = async (): Promise<JSX.Element> => {
    const user = await requireUser();
    const { exam, domains } = getCatalog();

    // Started here and not awaited, so the page is sent at once and the parts fill in as their data arrives. The
    // session has been checked above, which a streamed response needs. One read of the progress serves both the
    // accuracy of the domains and the recent attempts, and a failure of one read leaves the other parts as they are.
    const deps = quizDeps();
    const progress = load('your progress', () => getProgress(deps, user.id, { recentLimit: OVERVIEW_RECENT_LIMIT }));
    const recommendations = load('your recommendations', () => getRecommendations(deps, user.id));

    return (
        <AppShell user={user} currentPath={STUDY_PATH}>
            {domains.length === 0 ? (
                <>
                    <h1 className="page-title">Study</h1>
                    <p className="page-subtitle">No domains available yet.</p>
                </>
            ) : (
                <>
                    <h1 className="text-xl font-medium">{exam.title}</h1>
                    <p className="text-muted">Exam code: {formatExamCode(exam.code)}</p>

                    <section className="mt-12">
                        <Suspense fallback={<PanelLoading label="Loading your next step..." />}>
                            <NextStep recommendations={recommendations} />
                        </Suspense>
                    </section>

                    <section className="mt-16">
                        <h2 className="mb-4 text-2xl font-medium">Domains</h2>
                        <DomainOverview domains={domains} progress={progress} />
                    </section>

                    <section className="mt-16">
                        <h2 className="mb-4 text-2xl font-medium">Recent attempts</h2>
                        <Suspense fallback={<PanelLoading label="Loading your recent attempts..." />}>
                            <RecentAttempts progress={progress} />
                        </Suspense>
                    </section>
                </>
            )}
        </AppShell>
    );
};

export default StudyPage;
