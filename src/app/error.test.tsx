import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorPage from './error';

const SECRET = 'SQLITE_CANTOPEN: unable to open /srv/app/data/app.sqlite';

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the error page', () => {
    it('says that something went wrong, and never shows the message of the error', () => {
        const { container } = render(<ErrorPage error={new Error(SECRET)} retry={vi.fn()} />);

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Something went wrong');
        expect(container.textContent).not.toContain('SQLITE');
        expect(container.textContent).not.toContain('/srv/app');
    });

    it('does not show a value that is not an error either', () => {
        const { container } = render(<ErrorPage error={{ password: 'hunter2' }} retry={vi.fn()} />);

        expect(container.textContent).not.toContain('hunter2');
    });

    it('asks Next.js to render the page again when the person presses the retry button', () => {
        const retry = vi.fn<() => void>();
        render(<ErrorPage error={new Error(SECRET)} retry={retry} />);

        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

        expect(retry).toHaveBeenCalledTimes(1);
    });

    it('leads back to the study page', () => {
        render(<ErrorPage error={new Error(SECRET)} retry={vi.fn()} />);

        expect(screen.getByRole('link', { name: '← Back to study' })).toHaveAttribute('href', '/study');
    });

    it('is announced to screen readers as an alert', () => {
        render(<ErrorPage error={new Error(SECRET)} retry={vi.fn()} />);

        expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    });

    it('logs the error for the browser console, where it can be matched with the server log', () => {
        const error = new Error(SECRET);

        render(<ErrorPage error={error} retry={vi.fn()} />);

        expect(console.error).toHaveBeenCalledWith('[app] The page failed to render.', error);
    });
});
