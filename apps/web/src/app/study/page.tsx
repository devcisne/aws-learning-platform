import Link from 'next/link';
import { ExamCode } from '@aws-learning-platform/types';
import { fetchExamDomains, fetchMeProgress, fetchMeRecommendations } from '../../lib/content-api';
import { AuthActions } from '@/components/auth-actions';
import { ProgressWidgets } from '@/components/progress-widgets';
import { RecommendationCards } from '@/components/recommendation-cards';

const StudyPage = async () => {
    const [data, progress, recommendations] = await Promise.all([
        fetchExamDomains(ExamCode.DVA_C02),
        fetchMeProgress(),
        fetchMeRecommendations(),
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
                <Link
                    href="/progress"
                    className="mt-3 inline-flex rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
                >
                    Open full progress dashboard →
                </Link>

                {progress ? (
                    <div className="mt-6">
                        <ProgressWidgets progress={progress} recentAttemptsLimit={5} />
                    </div>
                ) : null}

                {recommendations ? (
                    <div className="mt-6">
                        <RecommendationCards data={recommendations} />
                    </div>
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
