'use client';

import { ExamCode, ExamDomain, QuizMode } from '@aws-learning-platform/types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { startQuizAttempt } from '../../../lib/quiz-api';

type DomainsPayload = {
    domains: ExamDomain[];
};

export default function QuizStartPage() {
    const router = useRouter();

    const [token, setToken] = useState('');
    const [mode, setMode] = useState<QuizMode>('topic');
    const [topicId, setTopicId] = useState('');
    const [limit, setLimit] = useState(10);

    const [isLoadingDomains, setIsLoadingDomains] = useState(true);
    const [domainsError, setDomainsError] = useState<string | null>(null);
    const [domains, setDomains] = useState<ExamDomain[]>([]);

    const [isStarting, setIsStarting] = useState(false);
    const [startError, setStartError] = useState<string | null>(null);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const presetTopicId = params.get('topicId');
        if (presetTopicId) {
            setTopicId(presetTopicId);
        }
    }, []);

    useEffect(() => {
        async function loadDomains() {
            setIsLoadingDomains(true);
            setDomainsError(null);

            try {
                const response = await fetch(`/api/exam/${ExamCode.DVA_C02}/domains`, {
                    cache: 'no-store',
                });

                if (!response.ok) {
                    throw new Error(`Failed to load domains (${response.status})`);
                }

                const payload = (await response.json()) as DomainsPayload;
                setDomains(payload.domains ?? []);
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Failed to load quiz topics';
                setDomainsError(message);
            } finally {
                setIsLoadingDomains(false);
            }
        }

        void loadDomains();
    }, []);

    const topics = useMemo(
        () => domains.flatMap((domain) => domain.topics.map((topic) => ({ ...topic, domainTitle: domain.title }))),
        [domains],
    );

    useEffect(() => {
        if (mode === 'topic' && !topicId && topics.length > 0) {
            setTopicId(topics[0].id);
        }
    }, [mode, topicId, topics]);

    async function handleStart(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setStartError(null);
        setIsStarting(true);

        try {
            const data = await startQuizAttempt({
                token,
                mode,
                topicId: mode === 'topic' ? topicId : undefined,
                limit,
            });

            const storageKey = `quiz-attempt:${data.attempt.id}`;
            sessionStorage.setItem(storageKey, JSON.stringify(data));
            router.push(`/quiz/attempt/${data.attempt.id}`);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to start quiz';
            setStartError(message);
        } finally {
            setIsStarting(false);
        }
    }

    return (
        <main className="mx-auto max-w-3xl p-6">
            <Link href="/study" className="text-sm text-blue-600 hover:underline">
                ← Back to study
            </Link>

            <h1 className="mt-3 text-2xl font-semibold">Start Quiz</h1>
            <p className="mt-2 text-sm text-gray-600">
                MVP note: paste a JWT access token from `/auth/login` while web auth wiring is pending.
            </p>

            <form onSubmit={handleStart} className="mt-6 space-y-4 rounded-lg border p-4">
                <label className="block text-sm">
                    <span className="mb-1 block font-medium">Access token</span>
                    <textarea
                        value={token}
                        onChange={(event) => setToken(event.target.value)}
                        rows={4}
                        required
                        className="w-full rounded border px-3 py-2 text-sm"
                        placeholder="Paste JWT token here"
                    />
                </label>

                <label className="block text-sm">
                    <span className="mb-1 block font-medium">Mode</span>
                    <select
                        value={mode}
                        onChange={(event) => setMode(event.target.value as QuizMode)}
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
                                onChange={(event) => setTopicId(event.target.value)}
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
                        onChange={(event) => setLimit(Number(event.target.value) || 1)}
                        type="number"
                        min={1}
                        max={65}
                        className="w-full rounded border px-3 py-2"
                    />
                </label>

                {startError ? <p className="text-sm text-red-600">{startError}</p> : null}

                <button
                    type="submit"
                    disabled={isStarting || (mode === 'topic' && !topicId)}
                    className="rounded bg-black px-4 py-2 text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {isStarting ? 'Starting...' : 'Start quiz'}
                </button>
            </form>
        </main>
    );
}
