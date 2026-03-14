import { FinishQuizAttemptResponseDto } from '@aws-learning-platform/types';
import Link from 'next/link';

type QuizSummaryProps = {
    summary: FinishQuizAttemptResponseDto;
};

export const QuizSummary = ({ summary }: QuizSummaryProps) => {
    return (
        <main className="mx-auto max-w-4xl p-6">
            <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                ← Back to quiz start
            </Link>

            <h1 className="mt-3 text-2xl font-semibold">Quiz Summary</h1>
            <p className="mt-1 text-sm text-gray-600">
                Score: {summary.summary.correctCount}/{summary.attempt.totalQuestions} ({summary.summary.scorePercent}%)
            </p>

            <div className="mt-6 space-y-4">
                {summary.review.map((entry, index) => (
                    <article key={entry.questionId} className="rounded-lg border p-4">
                        <p className="text-xs text-gray-500">Q{index + 1}</p>
                        <h2 className="mt-1 text-base font-medium">{entry.prompt}</h2>
                        <p className={`mt-2 text-sm ${entry.isCorrect ? 'text-emerald-700' : 'text-red-700'}`}>
                            {entry.isCorrect ? 'Correct' : 'Incorrect'}
                        </p>
                        <p className="mt-2 text-sm text-gray-700">{entry.explanation}</p>
                    </article>
                ))}
            </div>
        </main>
    );
};
