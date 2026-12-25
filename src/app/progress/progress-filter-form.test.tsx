import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressFilterForm, type FilterValues } from './progress-filter-form';

const NO_FILTERS: FilterValues = { mode: '', from: '', to: '', recentLimit: '10' };

describe('ProgressFilterForm', () => {
    it('follows the address when it changes without a page load, such as after Reset', () => {
        const { rerender } = render(<ProgressFilterForm values={NO_FILTERS} errors={{}} />);
        // The person fills the form in and applies it, so the fields hold what was typed.
        fireEvent.change(screen.getByLabelText('Mode'), { target: { value: 'exam' } });
        fireEvent.change(screen.getByLabelText('From (UTC)'), { target: { value: '2026-12-01' } });
        fireEvent.change(screen.getByLabelText('Recent attempts'), { target: { value: '7' } });
        rerender(
            <ProgressFilterForm values={{ mode: 'exam', from: '2026-12-01', to: '', recentLimit: '7' }} errors={{}} />,
        );

        // Reset navigates to the plain address: the server renders the form again with the default values.
        rerender(<ProgressFilterForm values={NO_FILTERS} errors={{}} />);

        expect(screen.getByLabelText('Mode')).toHaveValue('');
        expect(screen.getByLabelText('From (UTC)')).toHaveValue('');
        expect(screen.getByLabelText('Recent attempts')).toHaveValue(10);
    });

    it('shows the values of another address, such as one reached with the back button', () => {
        const { rerender } = render(<ProgressFilterForm values={NO_FILTERS} errors={{}} />);
        fireEvent.change(screen.getByLabelText('To (UTC)'), { target: { value: '2026-12-24' } });

        rerender(
            <ProgressFilterForm
                values={{ mode: 'topic', from: '', to: '2026-12-10', recentLimit: '10' }}
                errors={{}}
            />,
        );

        expect(screen.getByLabelText('Mode')).toHaveValue('topic');
        expect(screen.getByLabelText('To (UTC)')).toHaveValue('2026-12-10');
    });
});
