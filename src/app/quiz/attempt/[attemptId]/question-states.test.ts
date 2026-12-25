import { describe, expect, it } from 'vitest';
import { finishCounts, questionStates, statusOf, type QuestionState } from './question-states';
import { questionOf, withheld } from './test-attempts';

const questions = (answers: Record<string, string[] | null>): Parameters<typeof questionStates>[0] =>
    Object.entries(answers).map(([key, selected]) => ({
        question: questionOf(key),
        answer: selected === null ? null : withheld(...selected),
    }));

// The state of the one question of `answers`.
const onlyState = (answers: Record<string, string[] | null>, selections: Record<string, string[]>): QuestionState => {
    const [state] = questionStates(questions(answers), selections);
    if (!state) throw new Error('No question.');
    return state;
};

describe('questionStates', () => {
    it('marks a question with a stored answer as answered and one without as unanswered', () => {
        const states = questionStates(questions({ q1: ['q1-a'], q2: null }), {});

        expect(states.map(statusOf)).toEqual(['answered', 'unanswered']);
    });

    it('keeps the order of the attempt and names each question by its key', () => {
        const states = questionStates(questions({ q2: null, q1: null }), {});

        expect(states.map(({ key }) => key)).toEqual(['q2', 'q1']);
    });

    it('marks a selection that was never saved as unsaved, and not as an answer', () => {
        const state = onlyState({ q1: null }, { q1: ['q1-b'] });

        expect(statusOf(state)).toBe('unsaved');
        expect(state).toMatchObject({ stored: false, unsaved: true });
    });

    it('marks a question that was answered and then changed as unsaved, though it still has a stored answer', () => {
        const state = onlyState({ q1: ['q1-a'] }, { q1: ['q1-b'] });

        expect(statusOf(state)).toBe('unsaved');
        expect(state).toMatchObject({ stored: true, unsaved: true });
    });

    it('does not mark a selection equal to the stored one, in any order', () => {
        const state = onlyState({ q1: ['q1-a', 'q1-b'] }, { q1: ['q1-b', 'q1-a'] });

        expect(statusOf(state)).toBe('answered');
    });

    it('does not mark a question whose selection was emptied again when nothing is stored', () => {
        expect(statusOf(onlyState({ q1: null }, { q1: [] }))).toBe('unanswered');
    });

    it('marks an answered question whose selection was cleared as unsaved', () => {
        expect(statusOf(onlyState({ q1: ['q1-a'] }, { q1: [] }))).toBe('unsaved');
    });
});

describe('finishCounts', () => {
    it('counts the questions without a stored answer, and the questions with an unsaved selection', () => {
        const states = questionStates(questions({ q1: ['q1-a'], q2: null, q3: null, q4: ['q4-a'], q5: null }), {
            q3: ['q3-b'],
            q4: ['q4-b'],
        });

        // q2, q3 and q5 have no stored answer; q3 and q4 have a selection that is not stored.
        expect(finishCounts(states)).toEqual({ unanswered: 3, unsaved: 2 });
    });

    it('counts nothing for an attempt that is fully answered and saved', () => {
        expect(finishCounts(questionStates(questions({ q1: ['q1-a'], q2: ['q2-a'] }), {}))).toEqual({
            unanswered: 0,
            unsaved: 0,
        });
    });
});
