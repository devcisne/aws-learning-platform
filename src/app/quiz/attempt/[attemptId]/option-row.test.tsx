import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OptionRow } from './option-row';

const LONG_TEXT = 'A very long option text that goes on and on '.repeat(8).trim();

const renderRow = (props: { isYourAnswer: boolean; isCorrectAnswer: boolean; withControl?: boolean }) =>
    render(
        <ul>
            <OptionRow
                letter="B"
                isYourAnswer={props.isYourAnswer}
                isCorrectAnswer={props.isCorrectAnswer}
                control={
                    props.withControl ? (nameId) => <input type="radio" aria-labelledby={nameId} readOnly /> : undefined
                }
            >
                {LONG_TEXT}
            </OptionRow>
        </ul>,
    );

describe('OptionRow', () => {
    it.each([true, false])(
        'keeps each badge in an element of its own, apart from the text (control: %s)',
        (withControl) => {
            renderRow({ isYourAnswer: true, isCorrectAnswer: true, withControl });

            const text = screen.getByText(LONG_TEXT);
            const yours = screen.getByText('Your answer');
            const correct = screen.getByText('Correct answer');
            for (const badge of [yours, correct]) {
                expect(text).not.toContainElement(badge);
                expect(badge).not.toContainElement(text);
                expect(badge.textContent).not.toContain(LONG_TEXT);
            }
            expect(yours).not.toBe(correct);
            expect(text.textContent).toBe(LONG_TEXT);
            // The badge cannot break, whatever the width.
            expect(yours).toHaveClass('whitespace-nowrap');
            expect(correct).toHaveClass('whitespace-nowrap');
        },
    );

    it('shows no badge for an option that is neither chosen nor correct', () => {
        renderRow({ isYourAnswer: false, isCorrectAnswer: false });

        expect(screen.queryByText('Your answer')).not.toBeInTheDocument();
        expect(screen.queryByText('Correct answer')).not.toBeInTheDocument();
    });

    it('marks the correct and the wrong row by their border style as well as colour', () => {
        const { unmount } = renderRow({ isYourAnswer: false, isCorrectAnswer: true });
        expect(screen.getByRole('listitem')).toHaveClass('border-solid');
        unmount();

        renderRow({ isYourAnswer: true, isCorrectAnswer: false });
        expect(screen.getByRole('listitem')).toHaveClass('border-dashed');
    });

    it('names the control by letter and text only, not by the badges', () => {
        renderRow({ isYourAnswer: true, isCorrectAnswer: true, withControl: true });

        expect(screen.getByRole('radio', { name: `B. ${LONG_TEXT}` })).toBeInTheDocument();
    });
});
