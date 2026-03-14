import { QuizQuestion, SubmitQuizAttemptAnswerResponseDto } from '@aws-learning-platform/types';
import { QuizFeedbackPanel } from './quiz-feedback-panel';

type QuizQuestionCardProps = {
    question: QuizQuestion;
    selectedOptionIds: string[];
    questionFeedback?: SubmitQuizAttemptAnswerResponseDto;
    isQuestionAnswered: boolean;
    onSelect: (optionId: string, checked: boolean) => void;
};

export const QuizQuestionCard = ({
    question,
    selectedOptionIds,
    questionFeedback,
    isQuestionAnswered,
    onSelect,
}: QuizQuestionCardProps) => {
    return (
        <article className="mt-6 rounded-lg border p-4">
            <p className="text-xs text-gray-500">
                {question.questionType} · {question.difficulty}
            </p>
            <h2 className="mt-2 text-base font-medium">{question.prompt}</h2>

            <ul className="mt-3 space-y-2">
                {question.options.map((option) => {
                    const isSelected = selectedOptionIds.includes(option.id);
                    const isCorrectOption = questionFeedback?.correctOptionIds.includes(option.id) ?? false;
                    const isWrongSelected = Boolean(questionFeedback) && isSelected && !isCorrectOption;

                    return (
                        <li key={option.id} className="rounded border px-3 py-2 text-sm">
                            <label className="flex cursor-pointer items-start gap-2">
                                <input
                                    type={question.questionType === 'single' ? 'radio' : 'checkbox'}
                                    name={question.id}
                                    checked={isSelected}
                                    disabled={isQuestionAnswered}
                                    onChange={(event) => onSelect(option.id, event.target.checked)}
                                />
                                <span>
                                    {option.sortOrder}. {option.content}
                                    {questionFeedback
                                        ? isCorrectOption
                                            ? <span className="ml-2 text-emerald-700">✓ correct</span>
                                            : isWrongSelected
                                                ? <span className="ml-2 text-red-700">✕ selected</span>
                                                : null
                                        : null}
                                </span>
                            </label>
                        </li>
                    );
                })}
            </ul>

            {questionFeedback ? <QuizFeedbackPanel feedback={questionFeedback} /> : null}
        </article>
    );
};
