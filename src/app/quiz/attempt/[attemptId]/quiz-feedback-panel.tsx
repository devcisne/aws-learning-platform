import type { JSX } from 'react';
import { useEffect, useRef } from 'react';
import type { AnswerDto } from '@/server/quiz/dto';

export type RevealedAnswerDto = Extract<AnswerDto, { feedbackWithheld: false }>;

type QuizFeedbackPanelProps = {
    feedback: RevealedAnswerDto;
    answeredCount: number;
    totalQuestions: number;
    // Moves focus here when the panel appears, so the result of the answer just given is read out.
    focusOnMount: boolean;
};

export const QuizFeedbackPanel = ({
    feedback,
    answeredCount,
    totalQuestions,
    focusOnMount,
}: QuizFeedbackPanelProps): JSX.Element => {
    const panel = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (focusOnMount) panel.current?.focus();
    }, [focusOnMount]);

    return (
        <div
            ref={panel}
            tabIndex={-1}
            role="group"
            aria-label="Feedback"
            className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-blue-300 dark:border-slate-700/70 dark:bg-slate-900/50"
        >
            <p
                className={`font-semibold ${feedback.isCorrect ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}
            >
                {feedback.isCorrect ? '✓ Correct answer' : '✕ Incorrect answer'}
            </p>
            <p className="mt-1 text-slate-700 dark:text-slate-200">{feedback.explanation}</p>
            <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                Progress: {answeredCount}/{totalQuestions}
            </p>
        </div>
    );
};
