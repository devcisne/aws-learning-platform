import Link from 'next/link';
import { ExamCode } from '@aws-learning-platform/types';
import { fetchExamDomains, fetchMeProgress } from '../../lib/content-api';
import { AuthActions } from '@/components/auth-actions';

const StudyPage = async () => {
    const [data, progress] = await Promise.all([
        fetchExamDomains(ExamCode.DVA_C02),
        fetchMeProgress(),
    ]);

    if (data.domains.length === 0) {
        return (
            <main className="app-shell">
                <section className="glass-card p-6 md:p-8">
                    <h1 className="page-title">Study</h1>
                    <p className="page-subtitle">No domains available yet.</p>
                </section>
            </main>
        );
    }

    return (
        <main className="app-shell">
            <AuthActions />
            <section className="glass-card mt-4 p-6 md:p-8">
                <h1 className="page-title">{data.exam.title}</h1>
                <p className="page-subtitle">Exam code: {data.exam.code}</p>

                {progress ? (
                    <section className="mt-6 space-y-4">
                        <div className="grid gap-3 md:grid-cols-4">
                            <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Completed attempts</p>
                                <p className="mt-1 text-2xl font-semibold">{progress.summary.attemptsCompleted}</p>
                            </article>
                            <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Questions answered</p>
                                <p className="mt-1 text-2xl font-semibold">{progress.summary.questionsAnswered}</p>
                            </article>
                            <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Correct answers</p>
                                <p className="mt-1 text-2xl font-semibold">{progress.summary.correctAnswers}</p>
                            </article>
                            <article className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Accuracy</p>
                                <p className="mt-1 text-2xl font-semibold text-blue-700 dark:text-blue-300">{progress.summary.accuracyPercent}%</p>
                            </article>
                        </div>

                        <div className="grid gap-4 lg:grid-cols-2">
                            <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Recent attempts</h2>
                                {progress.recentAttempts.length === 0 ? (
                                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No completed attempts yet.</p>
                                ) : (
                                    <ul className="mt-3 space-y-2">
                                        {progress.recentAttempts.slice(0, 5).map((attempt) => (
                                            <li
                                                key={attempt.attemptId}
                                                className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-sm dark:border-slate-700/70 dark:bg-slate-800/60"
                                            >
                                                <p className="font-medium">
                                                    {attempt.mode} · {attempt.correctCount}/{attempt.totalQuestions} · {attempt.scorePercent}%
                                                </p>
                                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                                    Finished {new Date(attempt.finishedAt).toLocaleString()}
                                                </p>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            <section className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
                                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Accuracy by domain</h2>
                                {progress.domainPerformance.length === 0 ? (
                                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">No domain stats yet.</p>
                                ) : (
                                    <ul className="mt-3 space-y-2">
                                        {progress.domainPerformance.map((domain) => (
                                            <li
                                                key={domain.domainId}
                                                className="rounded-lg border border-slate-200/70 bg-slate-50/80 px-3 py-2 text-sm dark:border-slate-700/70 dark:bg-slate-800/60"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="font-medium">{domain.domainTitle}</p>
                                                    <p className="text-blue-700 dark:text-blue-300">{domain.accuracyPercent}%</p>
                                                </div>
                                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                                    {domain.correctCount}/{domain.answeredCount} correct
                                                </p>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        </div>
                    </section>
                ) : null}

                <div className="mt-6 space-y-4">
                    {data.domains.map((domain) => (
                        <section
                            key={domain.id}
                            className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50"
                        >
                            <h2 className="text-lg font-semibold">
                                {domain.sortOrder}. {domain.title}
                            </h2>
                            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                                {domain.topics.length} topic{domain.topics.length === 1 ? '' : 's'}
                            </p>
                            <Link
                                href={`/study/domain/${domain.id}`}
                                className="mt-3 inline-flex rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
                            >
                                Browse topics →
                            </Link>
                        </section>
                    ))}
                </div>
            </section>
        </main>
    );
};

export default StudyPage;
