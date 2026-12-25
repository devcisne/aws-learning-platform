import Link from 'next/link';
import type { JSX } from 'react';
import type { CompletedAttemptDto, QuestionDto, ReviewEntryDto } from '@/server/quiz/dto';
import { formatCountdown } from './exam-countdown';
import { optionLetter } from './quiz-question-card';

type QuizSummaryProps = {
    attempt: CompletedAttemptDto;
    // Who is signed in, built on the server by the page.
    authBar: JSX.Element;
};

const reviewBadge = (entry: ReviewEntryDto): { label: string; className: string } => {
    if (!entry.isAnswered) {
        return {
            label: 'Not answered',
            className: 'bg-slate-100 text-slate-600 dark:bg-slate-700/40 dark:text-slate-300',
        };
    }

    return entry.isCorrect
        ? {
              label: 'Correct',
              className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
          }
        : { label: 'Incorrect', className: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' };
};

const getTimeUsedSeconds = ({ startedAt, finishedAt }: CompletedAttemptDto): number =>
    Math.max(0, Math.round((finishedAt - startedAt) / 1000));

// The options of one question as they were shown, with what was chosen and what was right said in words, so the
// review never depends on colour.
const ReviewOptions = ({ question, entry }: { question: QuestionDto; entry: ReviewEntryDto }): JSX.Element => (
    <ul className="mt-3 space-y-1.5 text-sm">
        {question.options.map((option, index) => {
            const isSelected = entry.selectedOptionIds.includes(option.id);
            const isCorrect = entry.correctOptionIds.includes(option.id);
            return (
                <li
                    key={option.id}
                    className="rounded-lg border border-slate-200/80 px-3 py-1.5 dark:border-slate-700/70"
                >
                    <span className="font-medium text-slate-500 dark:text-slate-400">{optionLetter(index)}.</span>{' '}
                    {option.content}
                    {isSelected ? (
                        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-700/40 dark:text-slate-200">
                            <span aria-hidden="true">{isCorrect ? '✓' : '✕'} </span>Your answer
                        </span>
                    ) : null}
                    {isCorrect ? (
                        <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            <span aria-hidden="true">✓ </span>Correct answer
                        </span>
                    ) : null}
                </li>
            );
        })}
    </ul>
);

export const QuizSummary = ({ attempt, authBar }: QuizSummaryProps): JSX.Element => {
    const { result } = attempt;
    const questions = new Map(attempt.questions.map(({ question }) => [question.key, question]));

    return (
        <main className="app-shell">
            <div className="mb-3">{authBar}</div>
            <Link href="/quiz/start" className="text-sm text-blue-600 hover:underline">
                ← Back to quiz start
            </Link>

            <section className="glass-card mt-3 p-6 md:p-8">
                <h1 className="page-title">Quiz Summary</h1>
                <p className="page-subtitle">
                    Score: {result.correctCount}/{result.totalQuestions} ({result.scorePercent}%)
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="inline-flex rounded-full border border-emerald-200/70 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                        {result.correctCount} correct out of {result.answeredCount} answered
                    </span>
                    <span className="inline-flex rounded-full border border-slate-200/80 bg-white/80 px-3 py-1 text-xs font-medium text-slate-600 dark:border-slate-700/70 dark:bg-slate-900/50 dark:text-slate-300">
                        Time used: {formatCountdown(getTimeUsedSeconds(attempt))}
                    </span>
                    {attempt.finishReason === 'expired' ? (
                        <span className="inline-flex rounded-full border border-amber-300/70 bg-amber-50/70 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                            Ended: time ran out
                        </span>
                    ) : null}
                </div>

                {result.domainBreakdown.length > 0 ? (
                    <table aria-label="Results by domain" className="mt-6 w-full text-left text-sm">
                        <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            <tr>
                                <th className="py-2 pr-3 font-medium">Domain</th>
                                <th className="py-2 pr-3 font-medium">Correct</th>
                                <th className="py-2 font-medium">Accuracy</th>
                            </tr>
                        </thead>
                        <tbody>
                            {result.domainBreakdown.map((row) => (
                                <tr
                                    key={row.domainSlug}
                                    className="border-t border-slate-200/80 dark:border-slate-700/70"
                                >
                                    <td className="py-2 pr-3">{row.domainTitle}</td>
                                    <td className="py-2 pr-3 tabular-nums">
                                        {row.correctCount}/{row.totalQuestions}
                                    </td>
                                    <td className="py-2 tabular-nums">{row.accuracyPercent}%</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : null}

                <div className="mt-6 space-y-4">
                    {result.review.map((entry, index) => {
                        const badge = reviewBadge(entry);
                        const question = questions.get(entry.questionKey);

                        return (
                            <article
                                key={entry.questionKey}
                                className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50"
                            >
                                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Q{index + 1}
                                </p>
                                <h2 className="mt-1 text-base font-semibold">{entry.prompt}</h2>
                                <p
                                    className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                                >
                                    {badge.label}
                                </p>
                                {question ? <ReviewOptions question={question} entry={entry} /> : null}
                                <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{entry.explanation}</p>
                            </article>
                        );
                    })}
                </div>
            </section>
        </main>
    );
};
