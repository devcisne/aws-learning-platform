'use client';

import { ExamCode } from '@aws-learning-platform/types';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ApiError, startQuizAttempt } from '../../../lib/quiz-api';
import { useExamTopics } from './use-exam-topics';
import { useQuizStartForm } from './use-quiz-start-form';

type QuizStartClientProps = {
    presetTopicId?: string;
};

export const QuizStartClient = ({ presetTopicId }: QuizStartClientProps) => {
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
        if (mode === 'topic' && !topicId && topics.length > 0) {
            setValue('topicId', topics[0].id, { shouldValidate: true });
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

            const storageKey = `quiz-attempt:${data.attempt.id}`;
            sessionStorage.setItem(storageKey, JSON.stringify(data));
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
        <main className="mx-auto max-w-3xl p-6">
            <Link href="/study" className="text-sm text-blue-600 hover:underline">
                ← Back to study
            </Link>

            <h1 className="mt-3 text-2xl font-semibold">Start Quiz</h1>
            <p className="mt-2 text-sm text-gray-600">Uses authenticated session from secure cookie.</p>

            {status === 'unauthenticated' ? (
                <p className="mt-2 text-sm text-amber-700">
                    Please <Link href="/auth/login" className="underline">log in</Link> before starting a quiz.
                </p>
            ) : null}

            <form onSubmit={handleStart} className="mt-6 space-y-4 rounded-lg border p-4">
                <label className="block text-sm">
                    <span className="mb-1 block font-medium">Mode</span>
                    <select
                        {...register('mode')}
                        className="w-full rounded border px-3 py-2"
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
                                className="w-full rounded border px-3 py-2"
                            >
                                {topics.map((topic) => (
                                    <option key={topic.id} value={topic.id}>
                                        {topic.domainTitle} — {topic.title}
                                    </option>
                                ))}
                            </select>
                        )}
                        {errors.topicId ? <p className="mt-1 text-sm text-red-600">{errors.topicId.message}</p> : null}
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
                        className="w-full rounded border px-3 py-2"
                    />
                    {errors.limit ? <p className="mt-1 text-sm text-red-600">{errors.limit.message}</p> : null}
                </label>

                {startError ? <p className="text-sm text-red-600">{startError}</p> : null}

                <button
                    type="submit"
                    disabled={
                        isStarting
                        || status !== 'authenticated'
                        || (mode === 'topic' && !topicId)
                    }
                    className="rounded bg-black px-4 py-2 text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {isStarting ? 'Starting...' : 'Start quiz'}
                </button>
            </form>
        </main>
    );
};
