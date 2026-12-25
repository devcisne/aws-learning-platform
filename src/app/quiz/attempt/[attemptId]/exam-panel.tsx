import type { JSX } from 'react';
import { statusOf, type QuestionState, type QuestionStatus } from './question-states';

type ExamPanelProps = {
    states: QuestionState[];
    currentIndex: number;
    // An action is under way (nothing can be finished meanwhile), and whether it is the finish itself.
    isPending: boolean;
    isFinishing: boolean;
    onGoTo: (index: number) => void;
    onFinish: () => void;
};

const STATUS_WORDS: Record<QuestionStatus, string> = {
    answered: 'answered',
    unanswered: 'not answered',
    unsaved: 'selection not saved',
};

// Answered is a strong fill, unanswered and unsaved are plain with a border you can see, unsaved also has a dot, and the
// current question has an outline set off from the number, which shows on a fill and on a plain one alike. Each also
// says it in its accessible name (below), so none of it depends on color.
const buttonClasses = (status: QuestionStatus, isCurrent: boolean): string =>
    [
        'relative h-9 w-full rounded-lg border text-sm tabular-nums',
        status === 'answered'
            ? 'border-muted bg-muted font-medium text-panel hover:border-ink hover:bg-ink'
            : 'border-control text-ink hover:bg-soft',
        isCurrent ? 'outline-2 outline-offset-2 outline-ink' : '',
    ]
        .filter(Boolean)
        .join(' ');

// The exam's numbered question list and the way to end it. The list scrolls inside the panel, so with 65 questions
// "Finish exam" stays where it is, at the bottom, in reach on a short window.
export const ExamPanel = ({
    states,
    currentIndex,
    isPending,
    isFinishing,
    onGoTo,
    onFinish,
}: ExamPanelProps): JSX.Element => (
    <nav aria-label="Exam questions" className="flex h-full flex-col px-4 pt-4 pb-6 lg:pt-3">
        {/* On large screens the button that hides the panel sits over this corner, so the title moves aside. */}
        <p className="hidden h-10 shrink-0 items-center font-semibold lg:flex lg:pl-11">Questions</p>

        <div className="min-h-0 flex-1 overflow-y-auto p-2 lg:mt-3">
            {/* Said here once, and not above every question. */}
            <p className="mb-4 text-sm text-muted">
                Timed exam. Answers are checked when the exam ends. You can change a saved answer until then.
            </p>
            <ol className="grid grid-cols-5 gap-1.5">
                {states.map((state, index) => {
                    const status = statusOf(state);
                    const isCurrent = index === currentIndex;
                    return (
                        <li key={state.key}>
                            <button
                                type="button"
                                onClick={() => onGoTo(index)}
                                aria-current={isCurrent ? 'step' : undefined}
                                aria-label={`Question ${index + 1}, ${STATUS_WORDS[status]}${isCurrent ? ', current' : ''}`}
                                className={buttonClasses(status, isCurrent)}
                            >
                                {index + 1}
                                {status === 'unsaved' ? (
                                    <span
                                        aria-hidden="true"
                                        className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-ink"
                                    />
                                ) : null}
                            </button>
                        </li>
                    );
                })}
            </ol>
            <p className="mt-4 text-sm text-muted">
                Filled: answered. Plain: not answered. Dot: selection not saved. Outline: the question you are on.
            </p>
        </div>

        <button type="button" onClick={onFinish} disabled={isPending} className="btn-secondary mt-4 w-full shrink-0">
            {isFinishing ? 'Finishing...' : 'Finish exam'}
        </button>
    </nav>
);
