import { SubmitQuizAttemptAnswerResponseDto } from '@aws-learning-platform/types';

type QuizFeedbackPanelProps = {
    feedback: SubmitQuizAttemptAnswerResponseDto;
};

export const QuizFeedbackPanel = ({ feedback }: QuizFeedbackPanelProps) => {
    return (
        <div className="mt-4 rounded border bg-gray-50 p-3 text-sm">
            <p className={feedback.isCorrect ? 'text-emerald-700' : 'text-red-700'}>
                {feedback.isCorrect ? 'Correct answer' : 'Incorrect answer'}
            </p>
            <p className="mt-1 text-gray-700">{feedback.explanation}</p>
            <p className="mt-1 text-xs text-gray-500">
                Progress: {feedback.progress.answeredCount}/{feedback.progress.totalQuestions}
            </p>
        </div>
    );
};
