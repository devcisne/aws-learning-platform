import type { AttemptQuestionDto } from '@/server/quiz/dto';

export const isSameSelection = (left: string[], right: string[]): boolean =>
    left.length === right.length && left.every((id) => right.includes(id));

// What the exam panel and the confirmation need to know about each question, from what the server stored and what the
// person has selected since. A selection counts only once it is saved, so `stored` and `unsaved` are separate facts:
// a question can have both, when an answer was saved and then changed.
export type QuestionState = {
    key: string;
    // The server holds an answer for it.
    stored: boolean;
    // The selection on screen differs from what is stored (or from nothing, when nothing is).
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

// The two numbers the confirmation states. They overlap on purpose: a question with a selection that was never saved
// is both unanswered (the server has nothing) and unsaved.
export const finishCounts = (states: QuestionState[]): FinishCounts => ({
    unanswered: states.filter(({ stored }) => !stored).length,
    unsaved: states.filter(({ unsaved }) => unsaved).length,
});
