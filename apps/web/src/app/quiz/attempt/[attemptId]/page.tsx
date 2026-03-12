'use client';

import { StartQuizAttemptResponseDto } from '@aws-learning-platform/types';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

const QuizAttemptPage = () => {
    const params = useParams<{ attemptId: string }>();
    const attemptId = params.attemptId;

    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [payload, setPayload] = useState<StartQuizAttemptResponseDto | null>(null);

    useEffect(() => {
        const storageKey = `quiz-attempt:${attemptId}`;
        const raw = sessionStorage.getItem(storageKey);

        if (!raw) {
            setError('Attempt payload not found in session. Please start a new quiz.');
            setIsLoading(false);
            return;
        }

        try {
            setPayload(JSON.parse(raw) as StartQuizAttemptResponseDto);
        } catch {
            setError('Failed to read attempt payload. Please restart the quiz.');
        } finally {
            setIsLoading(false);
        }
    }, [attemptId]);

    if (isLoading) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <p className="text-sm text-gray-600">Loading quiz attempt...</p>
            </main>
        );
    }

    if (error) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <p className="text-sm text-red-600">{error}</p>
                <Link href="/quiz/start" className="mt-3 inline-block text-blue-600 hover:underline">
                    Start a new quiz →
                </Link>
            </main>
        );
    }

    if (!payload || payload.questions.length === 0) {
        return (
            <main className="mx-auto max-w-4xl p-6">
                <p className="text-sm text-gray-600">No questions available for this attempt.</p>
            </main>
        );
    }

    return (
        <main className="mx-auto max-w-4xl p-6">
            <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                ← Back to quiz start
            </Link>

            <h1 className="mt-3 text-2xl font-semibold">Quiz Attempt</h1>
            <p className="mt-1 text-sm text-gray-600">
                Attempt {payload.attempt.id} · {payload.attempt.mode} · {payload.attempt.totalQuestions} question(s)
            </p>

            <div className="mt-6 space-y-6">
                {payload.questions.map((question, index) => (
                    <article key={question.id} className="rounded-lg border p-4">
                        <p className="text-xs text-gray-500">
                            Q{index + 1} · {question.questionType} · {question.difficulty}
                        </p>
                        <h2 className="mt-2 text-base font-medium">{question.prompt}</h2>

                        <ul className="mt-3 space-y-2">
                            {question.options.map((option) => (
                                <li key={option.id} className="rounded border px-3 py-2 text-sm">
                                    {option.sortOrder}. {option.content}
                                </li>
                            ))}
                        </ul>
                    </article>
                ))}
            </div>
        </main>
    );
};

export default QuizAttemptPage;
