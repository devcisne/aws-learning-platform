'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { BaseSyntheticEvent } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { loginSchema, type LoginInput } from '@/server/auth/schemas';
import { logIn } from '../actions';
import { useAuthForm } from '../use-auth-form';

type UseLoginFormResult = {
    form: UseFormReturn<LoginInput>;
    formError: string | null;
    onSubmit: (event?: BaseSyntheticEvent) => Promise<void>;
};

export const useLoginForm = (): UseLoginFormResult =>
    useAuthForm<LoginInput>({
        resolver: zodResolver(loginSchema),
        defaultValues: { email: '', password: '' },
        submit: logIn,
    });
