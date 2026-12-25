import type { JSX } from 'react';
import { useEffect, useId, useRef } from 'react';
import { Badge } from '@/components/badge';
import { Card } from '@/components/card';
import type { AnswerDto, QuestionDto } from '@/server/quiz/dto';
import { optionLetter } from './option-letter';
import { OptionRow } from './option-row';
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
        <Card as="article" className="mt-6">
            <h2
                ref={heading}
                tabIndex={-1}
                className="w-fit rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-blue-300"
            >
                <Badge tone="info">
                    Question {index + 1} of {totalQuestions}
                </Badge>
            </h2>
            <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-600 dark:text-slate-400">
                {question.questionType} · {question.difficulty}
            </p>

            <fieldset className="mt-1" aria-describedby={isMulti ? hintId : undefined} disabled={isLocked}>
                <legend className="text-lg font-semibold leading-snug">{question.prompt}</legend>
                {isMulti ? (
                    <p id={hintId} className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        Select all that apply (at least 2).
                    </p>
                ) : null}

                <ul className="mt-3 space-y-2">
                    {question.options.map((option, optionIndex) => {
                        return (
                            <OptionRow
                                key={option.id}
                                letter={optionLetter(optionIndex)}
                                control={(nameId) => (
                                    <input
                                        type={isMulti ? 'checkbox' : 'radio'}
                                        name={question.key}
                                        checked={selectedOptionIds.includes(option.id)}
                                        aria-labelledby={nameId}
                                        className="mt-0.5 h-4 w-4 accent-blue-600"
                                        onChange={(event) => onSelect(option.id, event.target.checked)}
                                    />
                                )}
                                isYourAnswer={feedback?.selectedOptionIds.includes(option.id) ?? false}
                                isCorrectAnswer={feedback?.correctOptionIds.includes(option.id) ?? false}
                            >
                                {option.content}
                            </OptionRow>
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
        </Card>
    );
};
