import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuizQuestionCard } from './quiz-question-card';
import { questionOf } from './test-attempts';

const renderCard = (isLocked: boolean) => {
    const onSelect = vi.fn();
    render(
        <QuizQuestionCard
            question={questionOf('q1')}
            index={0}
            totalQuestions={1}
            answeredCount={0}
            answer={null}
            selectedOptionIds={[]}
            isLocked={isLocked}
            focusHeading={false}
            focusFeedback={false}
            onSelect={onSelect}
        />,
    );
    return onSelect;
};

const rowOf = (name: RegExp): HTMLElement => {
    const row = screen.getByRole('radio', { name }).closest('label');
    if (!row) throw new Error('the option has no row');
    return row;
};

describe('QuizQuestionCard options', () => {
    it('selects the option once when the row is clicked outside its text', () => {
        const onSelect = renderCard(false);

        // The label is the row itself, padding and gaps included, so a click on it is a click outside the text.
        fireEvent.click(rowOf(/Option b of q1/));

        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onSelect).toHaveBeenCalledWith('q1-b', true);
    });

    it('selects the option once when its text is clicked', () => {
        const onSelect = renderCard(false);

        fireEvent.click(screen.getByText('Option c of q1'));

        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onSelect).toHaveBeenCalledWith('q1-c', true);
    });

    it('does not react to a click on a locked row', () => {
        const onSelect = renderCard(true);

        fireEvent.click(rowOf(/Option b of q1/));
        fireEvent.click(screen.getByText('Option c of q1'));

        expect(onSelect).not.toHaveBeenCalled();
        expect(screen.getByRole('radio', { name: /Option b of q1/ })).toBeDisabled();
    });
});
