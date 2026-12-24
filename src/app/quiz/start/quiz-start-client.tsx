'use client';

import { ExamCode } from '@/types/exam';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError, startQuizAttempt } from '../../../lib/quiz-api';
import { useExamTopics } from './use-exam-topics';
import { useQuizStartForm } from './use-quiz-start-form';

type QuizStartClientProps = {
    presetTopicId?: string;
};

export const QuizStartClient = ({ presetTopicId }: QuizStartClientProps): JSX.Element => {
    const router = useRouter();
    const { authedFetch, status } = useAuth();
    const [startError, setStartError] = useState<string | null>(null);
    const { form, normalizeQuestionLimit, bounds } = useQuizStartForm(presetTopicId);
    const topicsState = useExamTopics(ExamCode.DVA_C02);

    const {
        register,
        watch,
        setValue,
        handleSubmit,
        formState: { errors },
    } = form;

    const mode = watch('mode');
    const topicId = watch('topicId');

    const startMutation = useMutation({
        mutationFn: (payload: Parameters<typeof startQuizAttempt>[0]) => startQuizAttempt(payload, authedFetch),
    });

    const isStarting = startMutation.isPending;

    const { domains, status: topicsStatus, error: domainsError } = topicsState;
    const isLoadingDomains = topicsStatus === 'loading';

    const topics = useMemo(
        () => domains.flatMap((domain) => domain.topics.map((topic) => ({ ...topic, domainTitle: domain.title }))),
        [domains],
    );

    useEffect(() => {
        const [firstTopic] = topics;
        if (mode === 'topic' && !topicId && firstTopic) {
            setValue('topicId', firstTopic.id, { shouldValidate: true });
        }
    }, [mode, setValue, topicId, topics]);

    const handleStart = handleSubmit(async (values) => {
        if (status !== 'authenticated') {
            setStartError('You need to log in first.');
            return;
        }

        setStartError(null);

        try {
            const data = await startMutation.mutateAsync({
                mode: values.mode,
                topicId: values.mode === 'topic' ? values.topicId : undefined,
                limit: values.limit,
            });

            router.push(`/quiz/attempt/${data.attempt.id}`);
        } catch (error) {
            if (error instanceof ApiError) {
                setStartError(error.message);
            } else {
                const message = error instanceof Error ? error.message : 'Failed to start quiz';
                setStartError(message);
            }
        }
    });

    return (
        <main className="app-shell">
            <div className="glass-card p-6 md:p-8">
                <Link href="/study" className="text-sm text-blue-600 hover:underline">
                    ← Back to study
                </Link>

                <h1 className="page-title mt-4">Start Quiz</h1>
                <p className="page-subtitle">Pick a mode, tune the question count, and jump in.</p>

                {status === 'unauthenticated' ? (
                    <p className="mt-3 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                        Please{' '}
                        <Link href="/auth/login" className="underline">
                            log in
                        </Link>{' '}
                        before starting a quiz.
                    </p>
                ) : null}

                <form onSubmit={(event) => void handleStart(event)} className="mt-6 space-y-5">
                    <label className="block text-sm">
                        <span className="mb-1 block font-medium">Mode</span>
                        <select
                            {...register('mode')}
                            className="w-full rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-900/60 dark:focus:border-blue-400 dark:focus:ring-blue-900/40"
                        >
                            <option value="topic">Topic</option>
                            <option value="mixed">Mixed</option>
                            <option value="exam">Exam</option>
                        </select>
                    </label>

                    {mode === 'topic' ? (
                        <label className="block text-sm">
                            <span className="mb-1 block font-medium">Topic</span>
                            {isLoadingDomains ? (
                                <p className="text-sm text-gray-600">Loading topics...</p>
                            ) : domainsError ? (
                                <p className="text-sm text-red-600">{domainsError}</p>
                            ) : topics.length === 0 ? (
                                <p className="text-sm text-gray-600">No topics available.</p>
                            ) : (
                                <select
                                    {...register('topicId')}
                                    className="w-full rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-900/60 dark:focus:border-blue-400 dark:focus:ring-blue-900/40"
                                >
                                    {topics.map((topic) => (
                                        <option key={topic.id} value={topic.id}>
                                            {topic.domainTitle} — {topic.title}
                                        </option>
                                    ))}
                                </select>
                            )}
                            {errors.topicId ? (
                                <p className="mt-1 text-sm text-red-600">{errors.topicId.message}</p>
                            ) : null}
                        </label>
                    ) : null}

                    <label className="block text-sm">
                        <span className="mb-1 block font-medium">Question limit</span>
                        <input
                            {...register('limit', {
                                setValueAs: normalizeQuestionLimit,
                            })}
                            type="number"
                            min={bounds.minLimit}
                            max={bounds.maxLimit}
                            className="w-full rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-900/60 dark:focus:border-blue-400 dark:focus:ring-blue-900/40"
                        />
                        {errors.limit ? <p className="mt-1 text-sm text-red-600">{errors.limit.message}</p> : null}
                    </label>

                    {startError ? <p className="text-sm text-red-600">{startError}</p> : null}

                    <button
                        type="submit"
                        disabled={isStarting || status !== 'authenticated' || (mode === 'topic' && !topicId)}
                        className="btn-primary"
                    >
                        {isStarting ? 'Starting...' : 'Start quiz'}
                    </button>
                </form>
            </div>
        </main>
    );
};
