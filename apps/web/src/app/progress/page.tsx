import Link from 'next/link';
import { QuizMode } from '@aws-learning-platform/types';
import { fetchMeProgress } from '@/lib/content-api';
import { AuthActions } from '@/components/auth-actions';
import { ProgressWidgets } from '@/components/progress-widgets';

type ProgressPageProps = {
    searchParams: Promise<{
        mode?: QuizMode;
        from?: string;
        to?: string;
        recentLimit?: string;
    }>;
};

const ProgressPage = async ({ searchParams }: ProgressPageProps) => {
    const query = await searchParams;
    const recentLimit = Number(query.recentLimit ?? 10);

    const progress = await fetchMeProgress({
        mode: query.mode,
        from: query.from,
        to: query.to,
        recentLimit: Number.isFinite(recentLimit) ? recentLimit : 10,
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

                <form className="mt-4 grid gap-3 rounded-xl border border-slate-200/80 bg-white/70 p-4 md:grid-cols-4 dark:border-slate-700/70 dark:bg-slate-900/50">
                    <label className="text-sm">
                        <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Mode</span>
                        <select
                            name="mode"
                            defaultValue={query.mode ?? ''}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900"
                        >
                            <option value="">All modes</option>
                            <option value="topic">Topic</option>
                            <option value="mixed">Mixed</option>
                            <option value="exam">Exam</option>
                        </select>
                    </label>

                    <label className="text-sm">
                        <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">From</span>
                        <input
                            type="date"
                            name="from"
                            defaultValue={query.from ?? ''}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900"
                        />
                    </label>

                    <label className="text-sm">
                        <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">To</span>
                        <input
                            type="date"
                            name="to"
                            defaultValue={query.to ?? ''}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900"
                        />
                    </label>

                    <label className="text-sm">
                        <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Recent attempts</span>
                        <input
                            type="number"
                            min={1}
                            max={50}
                            name="recentLimit"
                            defaultValue={String(Number.isFinite(recentLimit) ? recentLimit : 10)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900"
                        />
                    </label>

                    <div className="md:col-span-4 flex gap-2">
                        <button
                            type="submit"
                            className="inline-flex rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                        >
                            Apply filters
                        </button>
                        <Link
                            href="/progress"
                            className="inline-flex rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800"
                        >
                            Reset
                        </Link>
                    </div>
                </form>

                {progress ? (
                    <div className="mt-6">
                        <ProgressWidgets progress={progress} recentAttemptsLimit={Number.isFinite(recentLimit) ? recentLimit : 10} />
                    </div>
                ) : (
                    <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                        Please log in to view your progress.
                    </p>
                )}
            </section>
        </main>
    );
};

export default ProgressPage;
