import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/server/auth/types';

const logOut = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock('@/app/auth/actions', () => ({ logOut }));

const { SidebarNav } = await import('./sidebar-nav');

const user: AuthUser = { id: 'user-1', name: 'Ada Lovelace', email: 'ada@example.com' };

beforeEach(() => {
    logOut.mockReset();
    logOut.mockResolvedValue(undefined);
});

describe('the sidebar', () => {
    it('logs the user out through the log out action', async () => {
        render(
            <SidebarNav
                user={user}
                title="DVA-C02 Study"
                domains={[]}
                currentPath={undefined}
                foldedDomains={[]}
                accuracies={Promise.resolve(new Map())}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

        await waitFor(() => expect(logOut).toHaveBeenCalledTimes(1));
    });

    it('names the user, and has the main links', () => {
        render(
            <SidebarNav
                user={user}
                title="DVA-C02 Study"
                domains={[]}
                currentPath="/progress"
                foldedDomains={[]}
                accuracies={Promise.resolve(new Map())}
            />,
        );

        expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Progress' })).toHaveAttribute('aria-current', 'page');
        expect(screen.getByRole('link', { name: 'Quizzes and exams' })).toHaveAttribute('href', '/quiz/start');
    });
});
