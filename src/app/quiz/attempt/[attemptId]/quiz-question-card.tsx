import type { JSX } from 'react';
import { useEffect, useId, useRef } from 'react';
import type { AnswerDto, QuestionDto } from '@/server/quiz/dto';
import { optionLetter } from './option-letter';
import { OptionRow } from './option-row';
import { QuizFeedbackPanel } from './quiz-feedback-panel';

type QuizQuestionCardProps = {
    question: QuestionDto;
    // Position among the attempt's questions, from 0.
    index: number;
    totalQuestions: number;
    answer: AnswerDto | null;
    selectedOptionIds: string[];
    isLocked: boolean;
    // Move focus to the question's heading when it appears: set after the person moved to another question.
    focusHeading: boolean;
    // Move focus to the feedback when it appears: set after the person answered.
    focusFeedback: boolean;
    onSelect: (optionId: string, checked: boolean) => void;
};

const KIND_LABELS = { single: 'Single choice', multi: 'Multiple choice' } as const;

// One question on the page, with no box around it: the number, the question in the serif family, its options, and the
// feedback once there is some. What is done with it is in the action bar.
export const QuizQuestionCard = ({
    question,
    index,
    totalQuestions,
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
        <article>
            <h1
                ref={heading}
                tabIndex={-1}
                className="w-fit rounded font-sans text-base font-normal text-muted tabular-nums"
            >
                Question {index + 1} of {totalQuestions}
            </h1>
            <p className="mt-1 text-sm text-muted">
                {KIND_LABELS[question.questionType]} · {question.difficulty}
            </p>

            <fieldset className="mt-6" aria-describedby={isMulti ? hintId : undefined} disabled={isLocked}>
                <legend className="mb-6 font-serif text-[1.75rem] leading-[1.3] tracking-tight">
                    {question.prompt}
                </legend>
                {isMulti ? (
                    <p id={hintId} className="mb-4 text-muted">
                        Select all that apply (at least 2).
                    </p>
                ) : null}

                <ul className="space-y-2">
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
                                        className="mt-1.5 h-4 w-4 accent-ink"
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

            {feedback ? <QuizFeedbackPanel feedback={feedback} focusOnMount={focusFeedback} /> : null}
        </article>
    );
};
