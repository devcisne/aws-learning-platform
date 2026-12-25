import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionFailure } from '@/server/action-result';

const logIn = vi.hoisted(() => vi.fn<(input: { email: string; password: string }) => Promise<ActionFailure>>());
vi.mock('../actions', () => ({ logIn }));

const { LoginForm } = await import('./login-form');

const WRONG: ActionFailure = { ok: false, code: 'invalid_credentials', message: 'Incorrect email or password.' };

const fillIn = (email: string, password: string): void => {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
};

const submit = (): void => {
    fireEvent.click(screen.getByRole('button', { name: /^Log/ }));
};

beforeEach(() => {
    logIn.mockReset();
});

describe('LoginForm', () => {
    it('uses the right autocomplete hints and never submits by GET', () => {
        render(<LoginForm />);

        expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username');
        expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
        expect(screen.getByRole('button', { name: 'Log in' }).closest('form')).toHaveAttribute('method', 'post');
    });

    it('shows each field error next to its field and links it to the field', async () => {
        render(<LoginForm />);

        fillIn('not-an-email', '');
        submit();

        const email = screen.getByLabelText('Email');
        await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
        expect(email).toHaveAccessibleDescription('Enter a valid email address.');
        const password = screen.getByLabelText('Password');
        expect(password).toHaveAttribute('aria-invalid', 'true');
        expect(password).toHaveAccessibleDescription('Enter your password.');
        expect(logIn).not.toHaveBeenCalled();
    });

    it('sends the typed values to the action and marks nothing invalid when they are fine', async () => {
        logIn.mockResolvedValue(WRONG);
        render(<LoginForm />);

        fillIn('ada@example.com', 'correct horse');
        submit();

        await waitFor(() =>
            expect(logIn).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'correct horse' }),
        );
        expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid', 'true');
    });

    it('shows the failure the server answered with, as an alert, and stays usable', async () => {
        logIn.mockResolvedValue(WRONG);
        render(<LoginForm />);

        fillIn('ada@example.com', 'correct horse');
        submit();

        expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
        expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
    });

    it('shows a generic message when the action throws, never its text, and the form stays usable', async () => {
        logIn.mockRejectedValueOnce(new Error('connect ECONNREFUSED 10.0.0.1:5432'));
        render(<LoginForm />);

        fillIn('ada@example.com', 'correct horse');
        submit();

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Something went wrong');
        expect(alert).not.toHaveTextContent('ECONNREFUSED');
        await waitFor(() => expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled());

        logIn.mockResolvedValue(WRONG);
        submit();
        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Incorrect email or password.'));
    });

    it('cannot be submitted again while a submission is pending', async () => {
        let finish: (result: ActionFailure) => void = () => undefined;
        logIn.mockReturnValue(new Promise<ActionFailure>((resolve) => (finish = resolve)));
        render(<LoginForm />);

        fillIn('ada@example.com', 'correct horse');
        submit();

        const pending = await screen.findByRole('button', { name: 'Logging in...' });
        expect(pending).toBeDisabled();
        fireEvent.click(pending);
        expect(logIn).toHaveBeenCalledTimes(1);

        await act(async () => {
            finish(WRONG);
            await Promise.resolve();
        });
        await waitFor(() => expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled());
    });
});
