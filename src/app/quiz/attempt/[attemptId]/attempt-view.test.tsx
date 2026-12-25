import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AttemptView } from './attempt-view';

describe('AttemptView', () => {
    it('moves focus to the heading of the summary when the attempt ends on screen', () => {
        const { rerender } = render(
            <AttemptView running>
                <h1>Quiz Attempt</h1>
            </AttemptView>,
        );
        expect(document.body).toHaveFocus();

        rerender(
            <AttemptView running={false}>
                <h1 tabIndex={-1}>Quiz Summary</h1>
            </AttemptView>,
        );

        expect(screen.getByRole('heading', { name: 'Quiz Summary' })).toHaveFocus();
    });

    it('does not move focus when a finished attempt is opened directly', () => {
        render(
            <AttemptView running={false}>
                <h1 tabIndex={-1}>Quiz Summary</h1>
            </AttemptView>,
        );

        expect(document.body).toHaveFocus();
    });

    it('does not move focus again for a change that keeps the attempt running', () => {
        const { rerender } = render(
            <AttemptView running>
                <h1 tabIndex={-1}>Quiz Attempt</h1>
            </AttemptView>,
        );

        rerender(
            <AttemptView running>
                <h1 tabIndex={-1}>Quiz Attempt</h1>
                <p>One more answer</p>
            </AttemptView>,
        );

        expect(document.body).toHaveFocus();
    });
});
