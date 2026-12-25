import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The real action pulls in the server; what matters here is that the button calls it.
const logOut = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock('@/app/auth/actions', () => ({ logOut }));

const { AuthActions } = await import('./auth-actions');

describe('AuthActions', () => {
    it('shows who is signed in, a way to the progress page, and a logout button in a form', () => {
        render(<AuthActions user={{ id: 'u1', email: 'ada@example.com', name: 'Ada Lovelace' }} />);

        expect(screen.getByText('Signed in as Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Progress' })).toHaveAttribute('href', '/progress');
        expect(screen.getByRole('button', { name: 'Logout' }).closest('form')).not.toBeNull();
    });

    it('logs the user out when the logout button is pressed', async () => {
        logOut.mockResolvedValue(undefined);
        render(<AuthActions user={{ id: 'u1', email: 'ada@example.com', name: 'Ada Lovelace' }} />);

        fireEvent.click(screen.getByRole('button', { name: 'Logout' }));

        await waitFor(() => expect(logOut).toHaveBeenCalledTimes(1));
    });

    it('does not put the email or anything secret in the page', () => {
        const { container } = render(
            <AuthActions user={{ id: 'u1', email: 'ada@example.com', name: 'Ada Lovelace' }} />,
        );

        expect(container.textContent).not.toContain('ada@example.com');
        expect(container.innerHTML.toLowerCase()).not.toContain('password');
    });
});
