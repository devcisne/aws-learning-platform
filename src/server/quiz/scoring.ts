import type { QuestionSnapshot } from '../db/schema';
import { DomainError } from '../errors';

export const correctOptionIdsOf = (snapshot: QuestionSnapshot): string[] =>
    snapshot.options.filter((option) => option.isCorrect).map((option) => option.id);

// Refuses a selection that cannot be an answer to this question. Options must be the question's own, a `single`
// question takes exactly one, and a `multi` question at least two (the real exam says how many to select).
export const assertSelectionFits = (snapshot: QuestionSnapshot, selectedOptionIds: readonly string[]): void => {
    const known = new Set(snapshot.options.map((option) => option.id));
    if (!selectedOptionIds.every((id) => known.has(id))) {
        throw new DomainError('invalid', 'One or more selected options do not belong to this question.');
    }
    if (snapshot.questionType === 'single' && selectedOptionIds.length !== 1) {
        throw new DomainError('invalid', 'Select exactly one option.');
    }
    if (snapshot.questionType === 'multi' && selectedOptionIds.length < 2) {
        throw new DomainError('invalid', 'Select at least two options.');
    }
};

// All or nothing: correct only when the selection is exactly the set of correct options.
export const isSelectionCorrect = (snapshot: QuestionSnapshot, selectedOptionIds: readonly string[]): boolean => {
    const correct = new Set(correctOptionIdsOf(snapshot));
    const selected = new Set(selectedOptionIds);
    return selected.size === correct.size && [...selected].every((id) => correct.has(id));
};
