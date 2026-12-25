import Link from 'next/link';
import type { JSX } from 'react';
import { QUIZ_START_PATH } from '@/lib/paths';
import type { CompletedAttemptDto, QuestionDto, ReviewEntryDto } from '@/server/quiz/dto';
import { formatCountdown } from './exam-countdown';
import { modeLabel } from './mode-label';
import { optionLetter } from './option-letter';
import { OptionRow } from './option-row';

type QuizSummaryProps = {
    attempt: CompletedAttemptDto;
};

// The result of one question in words, with a symbol in front that is decoration: the word says it.
const resultOf = (entry: ReviewEntryDto): { glyph: string; word: string; tone: string } => {
    if (!entry.isAnswered) return { glyph: '–', word: 'Not answered', tone: 'text-negative' };
    return entry.isCorrect
        ? { glyph: '✓', word: 'Correct', tone: 'text-positive' }
        : { glyph: '✕', word: 'Incorrect', tone: 'text-negative' };
};

const getTimeUsedSeconds = ({ startedAt, finishedAt }: CompletedAttemptDto): number =>
    Math.max(0, Math.round((finishedAt - startedAt) / 1000));

// The options of one question as they were shown, with what was chosen and what was right said in words and by the
// row, so the review never depends on colour.
const ReviewOptions = ({ question, entry }: { question: QuestionDto; entry: ReviewEntryDto }): JSX.Element => (
    <ul className="space-y-2">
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

// The page of a finished attempt, in the shell with the sidebar (the page puts it there). The score is the heading,
// the facts are plain lines, and every question is a <details>: open when it was wrong or not answered, so the list
// of mistakes is what shows, and folded when it was right.
export const QuizSummary = ({ attempt }: QuizSummaryProps): JSX.Element => {
    const { result } = attempt;
    const questions = new Map(attempt.questions.map(({ question }) => [question.key, question]));

    return (
        <>
            {/* Focusable so the page can move focus here when the attempt ends. */}
            <h1 tabIndex={-1} className="page-title outline-hidden">
                {result.correctCount} of {result.totalQuestions} correct ({result.scorePercent}%)
            </h1>
            <p className="page-subtitle tabular-nums">
                {modeLabel(attempt.mode)} · {result.totalQuestions} questions · {result.answeredCount} answered · Time
                used: {formatCountdown(getTimeUsedSeconds(attempt))}
            </p>
            {attempt.finishReason === 'expired' ? (
                <p className="mt-2 text-lg font-medium text-negative">Time ran out, so the exam ended by itself.</p>
            ) : null}

            <div className="mt-8">
                <Link href={QUIZ_START_PATH} className="btn-primary">
                    New quiz
                </Link>
            </div>

            {result.domainBreakdown.length > 0 ? (
                <section className="mt-14">
                    <h2 className="text-2xl font-medium">Results by domain</h2>
                    <table aria-label="Results by domain" className="mt-4 w-full text-left">
                        <thead className="text-muted">
                            <tr>
                                <th className="py-2 pr-3 font-medium">Domain</th>
                                <th className="py-2 pr-3 font-medium">Correct</th>
                                <th className="py-2 font-medium">Accuracy</th>
                            </tr>
                        </thead>
                        <tbody>
                            {result.domainBreakdown.map((row) => (
                                <tr key={row.domainSlug} className="border-t border-line">
                                    <td className="py-3 pr-3">{row.domainTitle}</td>
                                    <td className="py-3 pr-3 tabular-nums">
                                        {row.correctCount}/{row.totalQuestions}
                                    </td>
                                    <td className="py-3 tabular-nums">{row.accuracyPercent}%</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
            ) : null}

            <section className="mt-14">
                <h2 className="text-2xl font-medium">Questions</h2>
                <div className="mt-4">
                    {result.review.map((entry, index) => {
                        const outcome = resultOf(entry);
                        const question = questions.get(entry.questionKey);

                        return (
                            <article key={entry.questionKey} className="border-t border-line">
                                <details open={!entry.isCorrect} className="group">
                                    <summary className="flex cursor-pointer list-none items-baseline gap-3 py-4 marker:content-none">
                                        <span
                                            aria-hidden="true"
                                            className="text-muted transition-transform group-open:rotate-90"
                                        >
                                            ▸
                                        </span>
                                        <span className="text-muted tabular-nums">{index + 1}.</span>
                                        <span className="min-w-0 flex-1">{entry.prompt}</span>
                                        <span className={`shrink-0 font-medium whitespace-nowrap ${outcome.tone}`}>
                                            <span aria-hidden="true">{outcome.glyph} </span>
                                            {outcome.word}
                                        </span>
                                    </summary>
                                    <div className="space-y-4 pb-6">
                                        {question ? <ReviewOptions question={question} entry={entry} /> : null}
                                        <p className="max-w-[68ch] leading-relaxed">{entry.explanation}</p>
                                    </div>
                                </details>
                            </article>
                        );
                    })}
                </div>
            </section>
        </>
    );
};
