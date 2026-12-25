import Link from 'next/link';
import type { JSX } from 'react';
import { AlertBox } from '@/components/alert-box';
import { AuthActions } from '@/components/auth-actions';
import { ProgressPanel } from '@/components/progress-panel';
import { StreamedPanel } from '@/components/streamed-panel';
import { requireUser } from '@/server/auth/request-session';
import { DEFAULT_RECENT_LIMIT, parseFilters, progressFiltersSchema } from '@/server/progress/filters';
import { ProgressFilterForm, type FilterValues } from './progress-filter-form';

type SearchParams = Record<string, string | string[] | undefined>;

type ProgressPageProps = {
    searchParams: Promise<SearchParams>;
};

// A parameter given twice arrives as a list. The form shows the first, and the filters reject the list.
const textOf = (value: string | string[] | undefined): string =>
    Array.isArray(value) ? (value[0] ?? '') : (value ?? '');

const ProgressPage = async ({ searchParams }: ProgressPageProps): Promise<JSX.Element> => {
    // The session is checked before anything is rendered or streamed, so a visitor without one gets a real redirect.
    const user = await requireUser();
    const query = await searchParams;
    const filters = parseFilters(progressFiltersSchema, query);
    const values: FilterValues = {
        mode: textOf(query.mode),
        from: textOf(query.from),
        to: textOf(query.to),
        recentLimit: textOf(query.recentLimit) || String(DEFAULT_RECENT_LIMIT),
    };

    return (
        <main className="app-shell">
            <AuthActions user={user} />

            <section className="glass-card mt-4 p-6 md:p-8">
                <Link href="/study" className="text-sm text-blue-600 hover:underline">
                    ← Back to study
                </Link>

                <h1 className="page-title mt-3">Progress Dashboard</h1>
                <p className="page-subtitle">Track your quiz performance trends and weak domains.</p>

                <ProgressFilterForm values={values} errors={filters.ok ? {} : filters.errors} />

                <div className="mt-6">
                    {filters.ok ? (
                        <StreamedPanel what="your progress" loadingLabel="Loading your progress...">
                            <ProgressPanel userId={user.id} filters={filters.value} />
                        </StreamedPanel>
                    ) : (
                        // Results for the rest of the filters would look like an answer to the question asked.
                        <AlertBox>Some filters are not valid. Fix the ones marked above to see your progress.</AlertBox>
                    )}
                </div>
            </section>
        </main>
    );
};

export default ProgressPage;
