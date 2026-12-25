'use client';

import type { JSX } from 'react';
import { FormError } from '@/components/form-error';
import { TextField } from '@/components/text-field';
import { useLoginForm } from './use-login-form';

export const LoginForm = (): JSX.Element => {
    const {
        form: {
            register,
            formState: { errors, isSubmitting },
        },
        formError,
        onSubmit,
    } = useLoginForm();

    return (
        // `method="post"` keeps the password out of the address if the form is submitted before the page has loaded.
        <form className="mt-6 space-y-4" method="post" noValidate onSubmit={(event) => void onSubmit(event)}>
            <TextField
                label="Email"
                type="email"
                autoComplete="username"
                required
                error={errors.email?.message}
                {...register('email')}
            />
            <TextField
                label="Password"
                type="password"
                autoComplete="current-password"
                required
                error={errors.password?.message}
                {...register('password')}
            />

            <FormError message={formError} />

            <button type="submit" disabled={isSubmitting} className="btn-primary">
                {isSubmitting ? 'Logging in...' : 'Log in'}
            </button>
        </form>
    );
};
