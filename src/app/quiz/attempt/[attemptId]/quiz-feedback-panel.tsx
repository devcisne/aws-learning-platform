import type { JSX } from 'react';
import { useEffect, useRef } from 'react';
import type { AnswerDto } from '@/server/quiz/dto';

export type RevealedAnswerDto = Extract<AnswerDto, { feedbackWithheld: false }>;

type QuizFeedbackPanelProps = {
    feedback: RevealedAnswerDto;
    // Moves focus here when the panel appears, so the result of the answer just given is read out.
    focusOnMount: boolean;
};

export const QuizFeedbackPanel = ({ feedback, focusOnMount }: QuizFeedbackPanelProps): JSX.Element => {
    const panel = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (focusOnMount) panel.current?.focus();
    }, [focusOnMount]);

    return (
        <div ref={panel} tabIndex={-1} role="group" aria-label="Feedback" className="mt-8 text-[1.0625rem]">
            <p className={`font-medium ${feedback.isCorrect ? 'text-positive' : 'text-negative'}`}>
                {feedback.isCorrect ? '✓ Correct answer' : '✕ Incorrect answer'}
            </p>
            <p className="mt-2 max-w-[68ch] leading-relaxed">{feedback.explanation}</p>
        </div>
    );
};
