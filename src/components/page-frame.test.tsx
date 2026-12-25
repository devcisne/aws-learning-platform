import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageFrame } from './page-frame';

vi.mock('@/app/auth/actions', () => ({ logOut: vi.fn() }));

const USER = { id: 'user-1', name: 'Ada Lovelace', email: 'ada@example.com' };

describe('PageFrame', () => {
    it('puts who is signed in first, before the way back and the content', () => {
        render(
            <PageFrame user={USER} back={{ href: '/study', to: 'study' }}>
                <h1>Content</h1>
            </PageFrame>,
        );

        const main = screen.getByRole('main');
        expect(main.firstElementChild).toHaveTextContent('Signed in as Ada Lovelace');
        expect(screen.getByRole('link', { name: '← Back to study' })).toHaveAttribute('href', '/study');
        expect(screen.getByRole('heading', { name: 'Content' })).toBeInTheDocument();
    });

    it('has no way back unless the page asks for one', () => {
        render(
            <PageFrame user={USER}>
                <h1>Content</h1>
            </PageFrame>,
        );

        expect(screen.queryByText(/back to/i)).not.toBeInTheDocument();
    });
});
