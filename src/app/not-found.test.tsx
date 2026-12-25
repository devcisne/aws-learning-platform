import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import NotFound from './not-found';

describe('the page for an address that does not exist', () => {
    it('says so and leads to the overview, with no sidebar and no need of a session', () => {
        render(<NotFound />);

        expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Go to the overview' })).toHaveAttribute('href', '/study');
        expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    });
});
