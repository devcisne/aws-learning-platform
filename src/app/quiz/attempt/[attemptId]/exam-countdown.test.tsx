import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ExamCountdown, formatCountdown } from './exam-countdown';

describe('ExamCountdown', () => {
    it('formats time as h:mm:ss', () => {
        expect(formatCountdown(7800)).toBe('2:10:00');
        expect(formatCountdown(65)).toBe('0:01:05');
        expect(formatCountdown(0)).toBe('0:00:00');
    });

    it('switches to the warning style in the last 5 minutes', () => {
        const { rerender } = render(<ExamCountdown remainingSeconds={301} />);
        expect(screen.getByRole('timer')).toHaveAttribute('data-warning', 'false');

        rerender(<ExamCountdown remainingSeconds={300} />);
        expect(screen.getByRole('timer')).toHaveAttribute('data-warning', 'true');
        expect(screen.getByRole('timer')).toHaveTextContent('0:05:00');
    });

    it('does not make the ticking display a live region', () => {
        render(<ExamCountdown remainingSeconds={1000} />);

        expect(screen.getByRole('timer')).not.toHaveAttribute('aria-live', 'assertive');
        expect(screen.getByRole('timer')).not.toHaveAttribute('aria-live', 'polite');
    });

    it('announces only at five minutes, one minute and zero', () => {
        const { rerender } = render(<ExamCountdown remainingSeconds={900} />);
        const announcement = screen.getByRole('status');
        expect(announcement).toHaveTextContent('');

        rerender(<ExamCountdown remainingSeconds={299} />);
        expect(announcement).toHaveTextContent('Less than 5 minutes remaining.');
        rerender(<ExamCountdown remainingSeconds={120} />);
        expect(announcement).toHaveTextContent('Less than 5 minutes remaining.');

        rerender(<ExamCountdown remainingSeconds={59} />);
        expect(announcement).toHaveTextContent('Less than 1 minute remaining.');

        rerender(<ExamCountdown remainingSeconds={0} />);
        expect(announcement).toHaveTextContent('Time is up.');
    });
});
