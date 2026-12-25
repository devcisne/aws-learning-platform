import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The real action pulls in the server; the form only needs something to point at.
vi.mock('@/app/auth/actions', () => ({ logOut: vi.fn() }));

const { AuthActions } = await import('./auth-actions');

describe('AuthActions', () => {
    it('shows who is signed in, a way to the progress page, and a logout button in a form', () => {
        render(<AuthActions user={{ id: 'u1', email: 'ada@example.com', name: 'Ada Lovelace' }} />);

        expect(screen.getByText('Signed in as Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Progress' })).toHaveAttribute('href', '/progress');
        expect(screen.getByRole('button', { name: 'Logout' }).closest('form')).not.toBeNull();
    });

    it('does not put the email or anything secret in the page', () => {
        const { container } = render(
            <AuthActions user={{ id: 'u1', email: 'ada@example.com', name: 'Ada Lovelace' }} />,
        );

        expect(container.textContent).not.toContain('ada@example.com');
        expect(container.innerHTML.toLowerCase()).not.toContain('password');
    });
});
