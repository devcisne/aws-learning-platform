'use client';

import { MeProgressResponseDto, QuizMode } from '@aws-learning-platform/types';
import { useEffect, useMemo, useState } from 'react';
import { ProgressWidgets } from '@/components/progress-widgets';
import { useAuth } from '@/lib/auth-context';

type ProgressClientProps = {
    initialProgress: MeProgressResponseDto | null;
    mode?: QuizMode;
    days?: number;
    recentAttemptsLimit: number;
};

export const ProgressClient = ({
    initialProgress,
    mode,
    days,
    recentAttemptsLimit,
}: ProgressClientProps) => {
    const { status, authedFetch } = useAuth();
    const [progress, setProgress] = useState<MeProgressResponseDto | null>(initialProgress);
    const [error, setError] = useState<string | null>(null);

    const requestUrl = useMemo(() => {
        const query = new URLSearchParams();
        if (mode) query.set('mode', mode);
        if (typeof days === 'number') query.set('days', String(days));
        if (typeof recentAttemptsLimit === 'number') {
            query.set('recentAttemptsLimit', String(recentAttemptsLimit));
        }

        const qs = query.toString();
        return qs ? `/api/me/progress?${qs}` : '/api/me/progress';
    }, [mode, days, recentAttemptsLimit]);

    useEffect(() => {
        if (status !== 'authenticated') {
            return;
        }

        let cancelled = false;

        const loadProgress = async () => {
            const response = await authedFetch(requestUrl, { method: 'GET' });
            if (cancelled) return;

            if (!response.ok) {
                if (response.status === 401) {
                    setProgress(null);
                    setError(null);
                    return;
                }

                setError(`Failed to load progress (${response.status})`);
                return;
            }

            const payload = (await response.json()) as MeProgressResponseDto;
            if (!cancelled) {
                setProgress(payload);
                setError(null);
            }
        };

        void loadProgress();

        return () => {
            cancelled = true;
        };
    }, [status, authedFetch, requestUrl]);

    if (progress) {
        return <ProgressWidgets progress={progress} recentAttemptsLimit={recentAttemptsLimit} />;
    }

    if (status === 'loading') {
        return <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Loading your progress…</p>;
    }

    if (error) {
        return <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>;
    }

    if (status === 'authenticated') {
        return (
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                We couldn&apos;t load your progress right now. Please try again.
            </p>
        );
    }

    return (
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
            Please log in to view your progress.
        </p>
    );
};
