import type { JSX } from 'react';
import { ActionBar, QUIET_BUTTON_CLASS } from '@/components/action-bar';
import { optionLetter } from './option-letter';
import type { QuestionDto } from '@/server/quiz/dto';
import type { RevealedAnswerDto } from './quiz-feedback-panel';

// What the bar says once a practice answer is in: the verdict in words, and the right answer when it was missed.
export const verdictOf = (question: QuestionDto, feedback: RevealedAnswerDto): string => {
    if (feedback.isCorrect) return 'Correct.';
    const letters = question.options
        .map((option, index) => (feedback.correctOptionIds.includes(option.id) ? optionLetter(index) : null))
        .filter((letter) => letter !== null);
    return letters.length === 1
        ? `Not quite. The answer is ${letters[0]}.`
        : `Not quite. The answers are ${letters.join(', ')}.`;
};

type PracticeActionsProps = {
    question: QuestionDto;
    // The revealed answer when this question has been answered, otherwise null.
    feedback: RevealedAnswerDto | null;
    isFirst: boolean;
    isLast: boolean;
    canSubmit: boolean;
    isSubmitting: boolean;
    isFinishing: boolean;
    isPending: boolean;
    onPrevious: () => void;
    onSkip: () => void;
    onSubmit: () => void;
    onNext: () => void;
    // "See results" and "Finish quiz" ask first when questions are unanswered; the screen decides.
    onFinish: () => void;
};

export const PracticeActions = ({
    question,
    feedback,
    isFirst,
    isLast,
    canSubmit,
    isSubmitting,
    isFinishing,
    isPending,
    onPrevious,
    onSkip,
    onSubmit,
    onNext,
    onFinish,
}: PracticeActionsProps): JSX.Element => {
    const showsResults = feedback !== null && isLast;

    return (
        <ActionBar
            start={
                <>
                    <button type="button" onClick={onPrevious} disabled={isFirst} className={QUIET_BUTTON_CLASS}>
                        Previous
                    </button>
                    {feedback === null && !isLast ? (
                        <button type="button" onClick={onSkip} className={QUIET_BUTTON_CLASS}>
                            Skip
                        </button>
                    ) : null}
                    {showsResults ? null : (
                        <button type="button" onClick={onFinish} disabled={isPending} className={QUIET_BUTTON_CLASS}>
                            {isFinishing ? 'Finishing...' : 'Finish quiz'}
                        </button>
                    )}
                </>
            }
            end={
                feedback === null ? (
                    <button type="button" onClick={onSubmit} disabled={!canSubmit} className="btn-primary">
                        {isSubmitting ? 'Submitting...' : 'Submit answer'}
                    </button>
                ) : (
                    <>
                        <p className={`font-medium ${feedback.isCorrect ? 'text-positive' : 'text-negative'}`}>
                            {verdictOf(question, feedback)}
                        </p>
                        {isLast ? (
                            <button type="button" onClick={onFinish} disabled={isPending} className="btn-primary">
                                {isFinishing ? 'Finishing...' : 'See results'}
                            </button>
                        ) : (
                            <button type="button" onClick={onNext} className="btn-primary">
                                Next question
                            </button>
                        )}
                    </>
                )
            }
        />
    );
};

type ExamActionsProps = {
    // "Saved", "Not saved yet", or that there is no answer yet, in words.
    saveStatus: string;
    isFirst: boolean;
    isLast: boolean;
    canSubmit: boolean;
    isSubmitting: boolean;
    onPrevious: () => void;
    onNext: () => void;
    onSave: () => void;
};

export const ExamActions = ({
    saveStatus,
    isFirst,
    isLast,
    canSubmit,
    isSubmitting,
    onPrevious,
    onNext,
    onSave,
}: ExamActionsProps): JSX.Element => (
    <ActionBar
        start={
            <>
                <button type="button" onClick={onPrevious} disabled={isFirst} className={QUIET_BUTTON_CLASS}>
                    Previous
                </button>
                <button type="button" onClick={onNext} disabled={isLast} className={QUIET_BUTTON_CLASS}>
                    Next
                </button>
            </>
        }
        end={
            <>
                {/* Not a live region: the polite "Answer saved." says it once, and the page keeps still otherwise. */}
                <p className="text-muted">{saveStatus}</p>
                <button type="button" onClick={onSave} disabled={!canSubmit} className="btn-primary">
                    {isSubmitting ? 'Saving...' : 'Save answer'}
                </button>
            </>
        }
    />
);
