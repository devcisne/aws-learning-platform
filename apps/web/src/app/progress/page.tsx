import Link from 'next/link';
import { QuizMode } from '@aws-learning-platform/types';
import { fetchMeProgress } from '@/lib/content-api';
import { AuthActions } from '@/components/auth-actions';
import { ProgressClient } from './progress-client';

type ProgressPageProps = {
    searchParams: Promise<{
        mode?: string;
        days?: string;
        recentAttemptsLimit?: string;
    }>;
};

const MODES: Array<{ label: string; value: QuizMode | 'all' }> = [
    { label: 'All modes', value: 'all' },
    { label: 'Topic', value: 'topic' },
    { label: 'Mixed', value: 'mixed' },
    { label: 'Exam', value: 'exam' },
];

const WINDOWS = [
    { label: 'All time', value: 0 },
    { label: 'Last 7d', value: 7 },
    { label: 'Last 30d', value: 30 },
    { label: 'Last 90d', value: 90 },
];

const LIMITS = [5, 10, 20];

const ProgressPage = async ({ searchParams }: ProgressPageProps) => {
    const params = await searchParams;

    const parsedMode = params.mode === 'topic' || params.mode === 'mixed' || params.mode === 'exam'
        ? params.mode
        : undefined;
    const parsedDays = params.days ? Number(params.days) : undefined;
    const parsedRecentAttemptsLimit = params.recentAttemptsLimit ? Number(params.recentAttemptsLimit) : undefined;

    const days = typeof parsedDays === 'number' && Number.isFinite(parsedDays) && parsedDays > 0
        ? Math.floor(parsedDays)
        : undefined;

    const recentAttemptsLimit = typeof parsedRecentAttemptsLimit === 'number'
        && Number.isFinite(parsedRecentAttemptsLimit)
        && parsedRecentAttemptsLimit > 0
        ? Math.min(50, Math.floor(parsedRecentAttemptsLimit))
        : 10;

    const createHref = (
        next: Partial<{ mode?: QuizMode; days?: number; recentAttemptsLimit?: number }>,
    ) => {
        const query = new URLSearchParams();
        const mode = next.mode ?? parsedMode;
        const daysValue = next.days ?? days;
        const limitValue = next.recentAttemptsLimit ?? recentAttemptsLimit;

        if (mode) query.set('mode', mode);
        if (daysValue) query.set('days', String(daysValue));
        if (limitValue) query.set('recentAttemptsLimit', String(limitValue));

        const qs = query.toString();
        return qs ? `/progress?${qs}` : '/progress';
    };

    const progress = await fetchMeProgress({
        mode: parsedMode,
        days,
        recentAttemptsLimit,
    });

    return (
        <main className="app-shell">
            <AuthActions />

            <section className="glass-card mt-4 p-6 md:p-8">
                <Link href="/study" className="text-sm text-blue-600 hover:underline">
                    ← Back to study
                </Link>

                <h1 className="page-title mt-3">Progress Dashboard</h1>
                <p className="page-subtitle">Track your quiz performance trends and weak domains.</p>

                <div className="mt-5 space-y-3 rounded-xl border border-slate-200/80 bg-white/70 p-4 dark:border-slate-700/70 dark:bg-slate-900/40">
                    <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Mode</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {MODES.map((entry) => {
                                const active = (entry.value === 'all' && !parsedMode)
                                    || (entry.value !== 'all' && parsedMode === entry.value);
                                const href = entry.value === 'all'
                                    ? createHref({ mode: undefined })
                                    : createHref({ mode: entry.value });

                                return (
                                    <Link
                                        key={entry.value}
                                        href={href}
                                        className={`rounded-md px-3 py-1.5 text-sm ${active
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                            }`}
                                    >
                                        {entry.label}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Time window</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {WINDOWS.map((entry) => {
                                const active = (entry.value === 0 && !days) || entry.value === days;
                                const href = entry.value === 0
                                    ? createHref({ days: undefined })
                                    : createHref({ days: entry.value });

                                return (
                                    <Link
                                        key={entry.label}
                                        href={href}
                                        className={`rounded-md px-3 py-1.5 text-sm ${active
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                            }`}
                                    >
                                        {entry.label}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Recent attempts shown</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {LIMITS.map((limit) => {
                                const active = recentAttemptsLimit === limit;
                                return (
                                    <Link
                                        key={limit}
                                        href={createHref({ recentAttemptsLimit: limit })}
                                        className={`rounded-md px-3 py-1.5 text-sm ${active
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                            }`}
                                    >
                                        {limit}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="mt-6">
                    <ProgressClient
                        initialProgress={progress}
                        mode={parsedMode}
                        days={days}
                        recentAttemptsLimit={recentAttemptsLimit}
                    />
                </div>
            </section>
        </main>
    );
};

export default ProgressPage;
