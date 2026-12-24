'use client';

import type { MeProgressQueryDto } from '@/types/progress';
import Link from 'next/link';
import type { JSX } from 'react';
import { useMeProgress, useMeRecommendations } from '@/lib/use-me-data';
import { ProgressWidgets } from './progress-widgets';
import { RecommendationCards } from './recommendation-cards';

// Per-user panels load in the browser with the in-memory access token. Fetching them during
// server rendering rotated the refresh token without updating the browser's cookie.

const DEFAULT_RECENT_LIMIT = 10;
const STUDY_RECENT_LIMIT = 5;

const LoadingLine = ({ label }: { label: string }) => (
    <p className="text-sm text-slate-600 dark:text-slate-300">{label}</p>
);

const ErrorMessage = ({ message }: { message: string }) => (
    <p
        role="alert"
        className="rounded-xl border border-red-300/70 bg-red-50/70 px-3 py-2 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300"
    >
        {message}
    </p>
);

type ProgressDashboardPanelProps = {
    filters: MeProgressQueryDto;
};

export const ProgressDashboardPanel = ({ filters }: ProgressDashboardPanelProps): JSX.Element => {
    const progress = useMeProgress(filters);

    switch (progress.status) {
        case 'loading':
            return <LoadingLine label="Loading your progress..." />;
        case 'signed-out':
            return (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Please log in to view your progress.{' '}
                    <Link href="/auth/login" className="text-blue-600 hover:underline">
                        Log in
                    </Link>
                </p>
            );
        case 'error':
            return <ErrorMessage message={progress.error} />;
        case 'success':
            return (
                <ProgressWidgets
                    progress={progress.data}
                    recentAttemptsLimit={filters.recentLimit ?? DEFAULT_RECENT_LIMIT}
                />
            );
    }
};

export const StudyProgressPanel = (): JSX.Element | null => {
    const progress = useMeProgress({});

    switch (progress.status) {
        case 'signed-out':
            return null;
        case 'loading':
            return (
                <div className="mt-6">
                    <LoadingLine label="Loading your progress..." />
                </div>
            );
        case 'error':
            return (
                <div className="mt-6">
                    <ErrorMessage message={progress.error} />
                </div>
            );
        case 'success':
            return (
                <div className="mt-6">
                    <ProgressWidgets progress={progress.data} recentAttemptsLimit={STUDY_RECENT_LIMIT} />
                </div>
            );
    }
};

export const StudyRecommendationsPanel = (): JSX.Element | null => {
    const recommendations = useMeRecommendations({});

    switch (recommendations.status) {
        case 'signed-out':
            return null;
        case 'loading':
            return (
                <div className="mt-6">
                    <LoadingLine label="Loading recommendations..." />
                </div>
            );
        case 'error':
            return (
                <div className="mt-6">
                    <ErrorMessage message={recommendations.error} />
                </div>
            );
        case 'success':
            return (
                <div className="mt-6">
                    <RecommendationCards data={recommendations.data} />
                </div>
            );
    }
};
