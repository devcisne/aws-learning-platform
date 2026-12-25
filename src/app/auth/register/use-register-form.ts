'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { BaseSyntheticEvent } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { registrationSchema, type RegistrationInput } from '@/server/auth/schemas';
import { register } from '../actions';
import { useActionForm } from '@/lib/use-action-form';

type UseRegisterFormResult = {
    form: UseFormReturn<RegistrationInput>;
    formError: string | null;
    onSubmit: (event?: BaseSyntheticEvent) => Promise<void>;
};

export const useRegisterForm = (): UseRegisterFormResult =>
    useActionForm<RegistrationInput>({
        resolver: zodResolver(registrationSchema),
        defaultValues: { name: '', email: '', password: '' },
        submit: register,
    });
