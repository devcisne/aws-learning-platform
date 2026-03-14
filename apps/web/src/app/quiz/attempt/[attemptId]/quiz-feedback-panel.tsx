import { SubmitQuizAttemptAnswerResponseDto } from '@aws-learning-platform/types';

type QuizFeedbackPanelProps = {
    feedback: SubmitQuizAttemptAnswerResponseDto;
};

export const QuizFeedbackPanel = ({ feedback }: QuizFeedbackPanelProps) => {
    return (
        <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 text-sm dark:border-slate-700/70 dark:bg-slate-900/50">
            <p className={`font-semibold ${feedback.isCorrect ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
                {feedback.isCorrect ? 'Correct answer' : 'Incorrect answer'}
            </p>
            <p className="mt-1 text-slate-700 dark:text-slate-200">{feedback.explanation}</p>
            <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                Progress: {feedback.progress.answeredCount}/{feedback.progress.totalQuestions}
            </p>
        </div>
    );
};
