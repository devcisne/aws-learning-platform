import type { AttemptQuestionDto } from '@/server/quiz/dto';

export const isSameSelection = (left: string[], right: string[]): boolean =>
    left.length === right.length && left.every((id) => right.includes(id));

// A selection counts only once it is saved, so `stored` and `unsaved` are separate facts: a question can have both,
// when an answer was saved and then changed.
export type QuestionState = {
    key: string;
    stored: boolean;
    unsaved: boolean;
};

export type QuestionStatus = 'answered' | 'unanswered' | 'unsaved';

// Unsaved wins over answered: the page must not say "answered" about a question whose current selection is not.
export const statusOf = ({ stored, unsaved }: QuestionState): QuestionStatus =>
    unsaved ? 'unsaved' : stored ? 'answered' : 'unanswered';

export const questionStates = (
    questions: AttemptQuestionDto[],
    selections: Record<string, string[]>,
): QuestionState[] =>
    questions.map(({ question, answer }) => {
        const selection = selections[question.key];
        const storedIds = answer?.selectedOptionIds ?? null;
        const unsaved =
            selection !== undefined &&
            (storedIds === null ? selection.length > 0 : !isSameSelection(storedIds, selection));
        return { key: question.key, stored: storedIds !== null, unsaved };
    });

export type FinishCounts = { unanswered: number; unsaved: number };

// They overlap on purpose: a selection that was never saved is both unanswered and unsaved.
export const finishCounts = (states: QuestionState[]): FinishCounts => ({
    unanswered: states.filter(({ stored }) => !stored).length,
    unsaved: states.filter(({ unsaved }) => unsaved).length,
});
