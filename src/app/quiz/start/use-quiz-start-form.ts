'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

const MIN_LIMIT = 1;
const MAX_LIMIT = 65;
const DEFAULT_LIMIT = 10;
const DEFAULT_EXAM_LIMIT = 65;

const quizStartSchema = z
    .object({
        mode: z.enum(['topic', 'mixed', 'exam']),
        topicId: z.string().optional(),
        limit: z.number().int().min(MIN_LIMIT).max(MAX_LIMIT),
    })
    .superRefine((value, context) => {
        if (value.mode === 'topic' && !value.topicId) {
            context.addIssue({
                code: 'custom',
                message: 'Please select a topic',
                path: ['topicId'],
            });
        }
    });

export type QuizStartFormValues = z.infer<typeof quizStartSchema>;

const normalizeQuestionLimit = (value: unknown): number => {
    const parsed = Number.parseInt(String(value), 10);
    if (Number.isNaN(parsed)) {
        return MIN_LIMIT;
    }

    return Math.max(MIN_LIMIT, Math.min(MAX_LIMIT, parsed));
};

type UseQuizStartFormResult = {
    form: UseFormReturn<QuizStartFormValues>;
    normalizeQuestionLimit: (value: unknown) => number;
    bounds: { minLimit: number; maxLimit: number };
};

export const useQuizStartForm = (presetTopicId?: string): UseQuizStartFormResult => {
    const form = useForm<QuizStartFormValues>({
        resolver: zodResolver(quizStartSchema),
        defaultValues: {
            mode: 'topic',
            topicId: presetTopicId ?? '',
            limit: DEFAULT_LIMIT,
        },
    });

    // Exam mode mirrors the real exam length; leaving it restores the default unless the user changed it.
    useEffect(() => {
        // `subscribe` is used instead of `watch(callback)`, which React Compiler cannot memoize safely.
        return form.subscribe({
            name: 'mode',
            formState: { values: true },
            callback: ({ values }) => {
                if (values.mode === 'exam') {
                    form.setValue('limit', DEFAULT_EXAM_LIMIT, { shouldValidate: true });
                } else if (values.limit === DEFAULT_EXAM_LIMIT) {
                    form.setValue('limit', DEFAULT_LIMIT, { shouldValidate: true });
                }
            },
        });
    }, [form]);

    return {
        form,
        normalizeQuestionLimit,
        bounds: { minLimit: MIN_LIMIT, maxLimit: MAX_LIMIT },
    };
};
