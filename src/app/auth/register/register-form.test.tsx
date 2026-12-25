import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionFailure } from '@/server/action-result';

type Registration = { email: string; name: string; password: string };
const register = vi.hoisted(() => vi.fn<(input: Registration) => Promise<ActionFailure>>());
vi.mock('../actions', () => ({ register }));

const { RegisterForm } = await import('./register-form');

const type = (label: string, value: string): void => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

beforeEach(() => {
    register.mockReset();
});

describe('RegisterForm', () => {
    it('uses the right autocomplete hints and never submits by GET', () => {
        render(<RegisterForm />);

        expect(screen.getByLabelText('Name')).toHaveAttribute('autocomplete', 'name');
        expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email');
        expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
        expect(screen.getByRole('button', { name: 'Create account' }).closest('form')).toHaveAttribute(
            'method',
            'post',
        );
    });

    it('names the invalid field next to it: a short name, a malformed email, a short password', async () => {
        render(<RegisterForm />);

        type('Name', 'A');
        type('Email', 'nope');
        type('Password', 'short');
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

        await waitFor(() => expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true'));
        expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Name must be at least 2 characters.');
        expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter a valid email address.');
        expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
            'Password must be at least 8 characters.',
        );
        expect(register).not.toHaveBeenCalled();
    });

    it('shows a failure from the server, such as a taken email, as an alert', async () => {
        register.mockResolvedValue({
            ok: false,
            code: 'conflict',
            message: 'An account with this email already exists.',
        });
        render(<RegisterForm />);

        type('Name', 'Ada Lovelace');
        type('Email', 'ada@example.com');
        type('Password', 'correct horse');
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists.');
        expect(register).toHaveBeenCalledWith({
            name: 'Ada Lovelace',
            email: 'ada@example.com',
            password: 'correct horse',
        });
    });

    it('shows a generic message when the action throws', async () => {
        register.mockRejectedValue(new Error('SQLITE_BUSY'));
        render(<RegisterForm />);

        type('Name', 'Ada Lovelace');
        type('Email', 'ada@example.com');
        type('Password', 'correct horse');
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
        await waitFor(() => expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled());
    });
});
