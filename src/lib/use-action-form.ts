'use client';

import { unstable_rethrow } from 'next/navigation';
import type { BaseSyntheticEvent } from 'react';
import { useState } from 'react';
import type { DefaultValues, FieldValues, Resolver, UseFormReturn } from 'react-hook-form';
import { useForm } from 'react-hook-form';
import type { ActionFailure } from '@/server/action-result';

// What the person sees when something unexpected happened. The details are for the server log.
export const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';

type UseActionFormOptions<Values extends FieldValues> = {
    resolver: Resolver<Values>;
    defaultValues: DefaultValues<Values>;
    // A Server Action. It returns only when it refused; on success it redirects instead.
    submit: (values: Values) => Promise<ActionFailure>;
};

export type UseActionFormResult<Values extends FieldValues> = {
    form: UseFormReturn<Values>;
    // About the form as a whole: what the server refused with, or that something unexpected happened.
    formError: string | null;
    onSubmit: (event?: BaseSyntheticEvent) => Promise<void>;
};

// A form that submits to a Server Action: validate in the browser with the schema, call the action, and show what
// comes back. `form.formState.isSubmitting` is true until the action settles, which is what keeps the button disabled.
export const useActionForm = <Values extends FieldValues>({
    resolver,
    defaultValues,
    submit,
}: UseActionFormOptions<Values>): UseActionFormResult<Values> => {
    const form = useForm<Values>({ resolver, defaultValues });
    const [formError, setFormError] = useState<string | null>(null);

    const onSubmit = form.handleSubmit(async (values) => {
        setFormError(null);
        try {
            setFormError((await submit(values)).message);
        } catch (error) {
            // A successful action navigates by throwing a redirect, which Next.js must be allowed to see.
            unstable_rethrow(error);
            setFormError(UNEXPECTED_ERROR_MESSAGE);
        }
    });

    return { form, formError, onSubmit };
};
