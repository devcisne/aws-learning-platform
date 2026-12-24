import type { JSX } from 'react';
import type { QuizQuestion } from '@/types/quiz';
import { QuizFeedbackPanel } from './quiz-feedback-panel';
import type { RevealedAnswerState } from './use-quiz-attempt-session';

type QuizQuestionCardProps = {
    question: QuizQuestion;
    selectedOptionIds: string[];
    questionFeedback?: RevealedAnswerState;
    isQuestionLocked: boolean;
    answeredCount: number;
    totalQuestions: number;
    onSelect: (optionId: string, checked: boolean) => void;
};

export const QuizQuestionCard = ({
    question,
    selectedOptionIds,
    questionFeedback,
    isQuestionLocked,
    answeredCount,
    totalQuestions,
    onSelect,
}: QuizQuestionCardProps): JSX.Element => {
    return (
        <article className="mt-6 rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm dark:border-slate-700/70 dark:bg-slate-900/50">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {question.questionType} · {question.difficulty}
            </p>
            <h2 className="mt-2 text-lg font-semibold leading-snug">{question.prompt}</h2>

            <ul className="mt-3 space-y-2">
                {question.options.map((option) => {
                    const isSelected = selectedOptionIds.includes(option.id);
                    const isCorrectOption = questionFeedback?.correctOptionIds.includes(option.id) ?? false;
                    const isWrongSelected = Boolean(questionFeedback) && isSelected && !isCorrectOption;

                    return (
                        <li
                            key={option.id}
                            className="rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-sm transition hover:border-blue-300 hover:bg-blue-50/40 dark:border-slate-700/70 dark:bg-slate-900/50 dark:hover:border-blue-500/60 dark:hover:bg-blue-500/10"
                        >
                            <label className="flex cursor-pointer items-start gap-2.5">
                                <input
                                    type={question.questionType === 'single' ? 'radio' : 'checkbox'}
                                    name={question.id}
                                    checked={isSelected}
                                    disabled={isQuestionLocked}
                                    className="mt-0.5 h-4 w-4 accent-blue-600"
                                    onChange={(event) => onSelect(option.id, event.target.checked)}
                                />
                                <span>
                                    <span className="font-medium text-slate-500 dark:text-slate-400">
                                        {option.sortOrder}.
                                    </span>{' '}
                                    {option.content}
                                    {questionFeedback ? (
                                        isCorrectOption ? (
                                            <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                                ✓ correct
                                            </span>
                                        ) : isWrongSelected ? (
                                            <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/20 dark:text-red-300">
                                                ✕ selected
                                            </span>
                                        ) : null
                                    ) : null}
                                </span>
                            </label>
                        </li>
                    );
                })}
            </ul>

            {questionFeedback ? (
                <QuizFeedbackPanel
                    feedback={questionFeedback}
                    answeredCount={answeredCount}
                    totalQuestions={totalQuestions}
                />
            ) : null}
        </article>
    );
};
