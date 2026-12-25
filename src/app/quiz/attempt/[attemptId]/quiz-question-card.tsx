import type { JSX } from 'react';
import { useEffect, useId, useRef } from 'react';
import type { AnswerDto, QuestionDto } from '@/server/quiz/dto';
import { QuizFeedbackPanel } from './quiz-feedback-panel';

type QuizQuestionCardProps = {
    question: QuestionDto;
    // Position among the attempt's questions, from 0.
    index: number;
    totalQuestions: number;
    answeredCount: number;
    answer: AnswerDto | null;
    selectedOptionIds: string[];
    isLocked: boolean;
    // Move focus to the question's heading when it appears: set after the person moved to another question.
    focusHeading: boolean;
    // Move focus to the feedback when it appears: set after the person answered.
    focusFeedback: boolean;
    onSelect: (optionId: string, checked: boolean) => void;
};

export const optionLetter = (index: number): string => String.fromCharCode('A'.charCodeAt(0) + index);

export const QuizQuestionCard = ({
    question,
    index,
    totalQuestions,
    answeredCount,
    answer,
    selectedOptionIds,
    isLocked,
    focusHeading,
    focusFeedback,
    onSelect,
}: QuizQuestionCardProps): JSX.Element => {
    const heading = useRef<HTMLHeadingElement>(null);
    const hintId = useId();
    useEffect(() => {
        if (focusHeading) heading.current?.focus();
    }, [focusHeading]);

    const feedback = answer && !answer.feedbackWithheld ? answer : null;
    const isMulti = question.questionType === 'multi';

    return (
        <article className="mt-6 rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
            <h2
                ref={heading}
                tabIndex={-1}
                className="inline-flex rounded-full border border-blue-200/70 bg-blue-50/70 px-2.5 py-1 text-xs font-medium text-blue-700 outline-none focus-visible:ring-2 focus-visible:ring-blue-300 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300"
            >
                Question {index + 1} of {totalQuestions}
            </h2>
            <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {question.questionType} · {question.difficulty}
            </p>

            <fieldset className="mt-1" aria-describedby={isMulti ? hintId : undefined} disabled={isLocked}>
                <legend className="text-lg font-semibold leading-snug">{question.prompt}</legend>
                {isMulti ? (
                    <p id={hintId} className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Select all that apply (at least 2).
                    </p>
                ) : null}

                <ul className="mt-3 space-y-2">
                    {question.options.map((option, optionIndex) => {
                        const isSelected = selectedOptionIds.includes(option.id);
                        const isCorrectOption = feedback?.correctOptionIds.includes(option.id) ?? false;
                        const isWrongSelected =
                            feedback !== null && feedback.selectedOptionIds.includes(option.id) && !isCorrectOption;

                        return (
                            <li
                                key={option.id}
                                className="rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-sm transition hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-700/70 dark:bg-slate-900/50 dark:hover:border-blue-500/60 dark:hover:bg-blue-500/10"
                            >
                                <label className="flex cursor-pointer items-start gap-2.5">
                                    <input
                                        type={isMulti ? 'checkbox' : 'radio'}
                                        name={question.key}
                                        checked={isSelected}
                                        className="mt-0.5 h-4 w-4 accent-blue-600"
                                        onChange={(event) => onSelect(option.id, event.target.checked)}
                                    />
                                    <span>
                                        <span className="font-medium text-slate-500 dark:text-slate-400">
                                            {optionLetter(optionIndex)}.
                                        </span>{' '}
                                        {option.content}
                                        {isCorrectOption ? (
                                            <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                                ✓ correct
                                            </span>
                                        ) : isWrongSelected ? (
                                            <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/20 dark:text-red-300">
                                                ✕ selected
                                            </span>
                                        ) : null}
                                    </span>
                                </label>
                            </li>
                        );
                    })}
                </ul>
            </fieldset>

            {feedback ? (
                <QuizFeedbackPanel
                    feedback={feedback}
                    answeredCount={answeredCount}
                    totalQuestions={totalQuestions}
                    focusOnMount={focusFeedback}
                />
            ) : null}
        </article>
    );
};
