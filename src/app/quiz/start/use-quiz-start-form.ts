'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { BaseSyntheticEvent } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { useActionForm } from '@/lib/use-action-form';
import { LOGIN_PATH } from '@/server/auth/paths';
import {
    DEFAULT_EXAM_QUESTION_LIMIT,
    DEFAULT_QUESTION_LIMIT,
    MAX_QUESTION_LIMIT,
    startAttemptSchema,
    type StartAttemptInput,
} from '@/server/quiz/schemas';
import { startQuiz } from '../actions';
import type { StartPreset } from './preset';

const MIN_LIMIT = 1;

// A field that is empty or not a number counts as the smallest count, and one out of range as the nearest bound.
export const normalizeQuestionLimit = (value: unknown): number => {
    const parsed = Number.parseInt(String(value), 10);
    if (Number.isNaN(parsed)) {
        return MIN_LIMIT;
    }
    return Math.max(MIN_LIMIT, Math.min(MAX_QUESTION_LIMIT, parsed));
};

type UseQuizStartFormResult = {
    form: UseFormReturn<StartAttemptInput>;
    formError: string | null;
    onSubmit: (event?: BaseSyntheticEvent) => Promise<void>;
};

export const useQuizStartForm = (preset: StartPreset): UseQuizStartFormResult => {
    const router = useRouter();
    const { form, formError, onSubmit } = useActionForm<StartAttemptInput>({
        // The very schema the Server Action applies again.
        resolver: zodResolver(startAttemptSchema),
        defaultValues: {
            mode: preset.mode,
            topicSlug: preset.mode === 'topic' ? preset.topicSlug : undefined,
            limit: preset.mode === 'exam' ? DEFAULT_EXAM_QUESTION_LIMIT : DEFAULT_QUESTION_LIMIT,
        },
        submit: async (values) => {
            const failure = await startQuiz(values);
            if (failure.code === 'signed_out') {
                router.replace(LOGIN_PATH);
            }
            return failure;
        },
    });

    // Exam mode mirrors the real exam length; leaving it restores the default unless the user changed it. A topic is
    // only part of a topic quiz, so it is set and cleared with the mode.
    useEffect(() => {
        // `subscribe` is used instead of `watch(callback)`, which React Compiler cannot memoize safely.
        return form.subscribe({
            name: 'mode',
            formState: { values: true },
            callback: ({ values }) => {
                if (values.mode === 'exam') {
                    form.setValue('limit', DEFAULT_EXAM_QUESTION_LIMIT, { shouldValidate: true });
                } else if (values.limit === DEFAULT_EXAM_QUESTION_LIMIT) {
                    form.setValue('limit', DEFAULT_QUESTION_LIMIT, { shouldValidate: true });
                }
                const topicSlug = values.mode === 'topic' ? preset.topicSlug : undefined;
                if (values.topicSlug !== topicSlug) {
                    form.setValue('topicSlug', topicSlug, { shouldValidate: true });
                }
            },
        });
    }, [form, preset.topicSlug]);

    return { form, formError, onSubmit };
};
