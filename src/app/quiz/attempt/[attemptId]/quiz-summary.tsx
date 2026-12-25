import type { JSX } from 'react';
import { Badge, type BadgeTone } from '@/components/badge';
import { Card } from '@/components/card';
import type { CompletedAttemptDto, QuestionDto, ReviewEntryDto } from '@/server/quiz/dto';
import { formatCountdown } from './exam-countdown';
import { optionLetter } from './option-letter';
import { OptionRow } from './option-row';

type QuizSummaryProps = {
    attempt: CompletedAttemptDto;
};

const reviewBadge = (entry: ReviewEntryDto): { label: string; tone: BadgeTone } => {
    if (!entry.isAnswered) return { label: 'Not answered', tone: 'neutral' };
    return entry.isCorrect ? { label: 'Correct', tone: 'positive' } : { label: 'Incorrect', tone: 'negative' };
};

const getTimeUsedSeconds = ({ startedAt, finishedAt }: CompletedAttemptDto): number =>
    Math.max(0, Math.round((finishedAt - startedAt) / 1000));

// The options of one question as they were shown, with what was chosen and what was right said in words and by the
// row, so the review never depends on colour.
const ReviewOptions = ({ question, entry }: { question: QuestionDto; entry: ReviewEntryDto }): JSX.Element => (
    <ul className="mt-3 space-y-1.5">
        {question.options.map((option, index) => {
            return (
                <OptionRow
                    key={option.id}
                    letter={optionLetter(index)}
                    isYourAnswer={entry.selectedOptionIds.includes(option.id)}
                    isCorrectAnswer={entry.correctOptionIds.includes(option.id)}
                >
                    {option.content}
                </OptionRow>
            );
        })}
    </ul>
);

export const QuizSummary = ({ attempt }: QuizSummaryProps): JSX.Element => {
    const { result } = attempt;
    const questions = new Map(attempt.questions.map(({ question }) => [question.key, question]));

    return (
        <>
            {/* Focusable so the page can move focus here when the attempt ends. */}
            <h1 tabIndex={-1} className="page-title">
                Quiz Summary
            </h1>
            <p className="page-subtitle">
                Score: {result.correctCount}/{result.totalQuestions} ({result.scorePercent}%)
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge tone="positive">
                    {result.correctCount} correct out of {result.answeredCount} answered
                </Badge>
                <Badge>Time used: {formatCountdown(getTimeUsedSeconds(attempt))}</Badge>
                {attempt.finishReason === 'expired' ? <Badge tone="warning">Ended: time ran out</Badge> : null}
            </div>

            {result.domainBreakdown.length > 0 ? (
                <table aria-label="Results by domain" className="mt-6 w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">
                        <tr>
                            <th className="py-2 pr-3 font-medium">Domain</th>
                            <th className="py-2 pr-3 font-medium">Correct</th>
                            <th className="py-2 font-medium">Accuracy</th>
                        </tr>
                    </thead>
                    <tbody>
                        {result.domainBreakdown.map((row) => (
                            <tr key={row.domainSlug} className="border-t border-slate-200/80 dark:border-slate-700/70">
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
                        <Card key={entry.questionKey} as="article">
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-600 dark:text-slate-400">
                                Q{index + 1}
                            </p>
                            <h2 className="mt-1 text-base font-semibold">{entry.prompt}</h2>
                            <p className="mt-2">
                                <Badge tone={badge.tone}>{badge.label}</Badge>
                            </p>
                            {question ? <ReviewOptions question={question} entry={entry} /> : null}
                            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{entry.explanation}</p>
                        </Card>
                    );
                })}
            </div>
        </>
    );
};
