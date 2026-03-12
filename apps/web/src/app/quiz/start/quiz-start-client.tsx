'use client';

import { ExamCode, QuizMode } from '@aws-learning-platform/types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useMemo } from 'react';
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
    const { state, actions, bounds } = useQuizStartForm(presetTopicId);
    const topicsState = useExamTopics(ExamCode.DVA_C02);

    const { mode, topicId, limit } = state.form;
    const { status: submitStatus, error: startError } = state.submit;
    const isStarting = submitStatus === 'submitting';

    const { domains, status: topicsStatus, error: domainsError } = topicsState;
    const isLoadingDomains = topicsStatus === 'loading';

    const topics = useMemo(
        () => domains.flatMap((domain) => domain.topics.map((topic) => ({ ...topic, domainTitle: domain.title }))),
        [domains],
    );

    useEffect(() => {
        if (mode === 'topic' && !topicId && topics.length > 0) {
            actions.setTopicId(topics[0].id);
        }
    }, [actions, mode, topicId, topics]);

    const handleStart = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (status !== 'authenticated') {
            actions.setSubmitError('You need to log in first.');
            return;
        }

        actions.startSubmit();

        try {
            const data = await startQuizAttempt({
                mode,
                topicId: mode === 'topic' ? topicId : undefined,
                limit,
            }, authedFetch);

            const storageKey = `quiz-attempt:${data.attempt.id}`;
            sessionStorage.setItem(storageKey, JSON.stringify(data));
            router.push(`/quiz/attempt/${data.attempt.id}`);
        } catch (error) {
            if (error instanceof ApiError) {
                actions.setSubmitError(error.message);
            } else {
                const message = error instanceof Error ? error.message : 'Failed to start quiz';
                actions.setSubmitError(message);
            }
        } finally {
            actions.finishSubmit();
        }
    };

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
                        value={mode}
                        onChange={(event) => actions.setMode(event.target.value as QuizMode)}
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
                                value={topicId}
                                onChange={(event) => actions.setTopicId(event.target.value)}
                                className="w-full rounded border px-3 py-2"
                            >
                                {topics.map((topic) => (
                                    <option key={topic.id} value={topic.id}>
                                        {topic.domainTitle} — {topic.title}
                                    </option>
                                ))}
                            </select>
                        )}
                    </label>
                ) : null}

                <label className="block text-sm">
                    <span className="mb-1 block font-medium">Question limit</span>
                    <input
                        value={limit}
                        onChange={(event) => actions.setLimitInput(event.target.value)}
                        type="number"
                        min={bounds.minLimit}
                        max={bounds.maxLimit}
                        className="w-full rounded border px-3 py-2"
                    />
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
