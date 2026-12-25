import type { Metadata } from 'next';
import type { JSX } from 'react';
import { AlertBox } from '@/components/alert-box';
import { PageFrame } from '@/components/page-frame';
import { ProgressPanel } from '@/components/progress-panel';
import { StreamedPanel } from '@/components/streamed-panel';
import { STUDY_PATH } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';
import { DEFAULT_RECENT_LIMIT, parseFilters, progressFiltersSchema } from '@/server/progress/filters';
import { ProgressFilterForm, type FilterValues } from './progress-filter-form';

export const metadata: Metadata = { title: 'Progress' };

type SearchParams = Record<string, string | string[] | undefined>;

type ProgressPageProps = {
    searchParams: Promise<SearchParams>;
};

// A parameter given twice arrives as a list. The form shows the first, and the filters reject the list.
const textOf = (value: string | string[] | undefined): string =>
    Array.isArray(value) ? (value[0] ?? '') : (value ?? '');

const ProgressPage = async ({ searchParams }: ProgressPageProps): Promise<JSX.Element> => {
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
        <PageFrame user={user} back={{ href: STUDY_PATH, to: 'study' }}>
            <h1 className="page-title">Progress Dashboard</h1>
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
        </PageFrame>
    );
};

export default ProgressPage;
