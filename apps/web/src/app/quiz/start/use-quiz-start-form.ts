'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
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
                code: z.ZodIssueCode.custom,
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

export const useQuizStartForm = (presetTopicId?: string) => {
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
        const subscription = form.watch((values, { name }) => {
            if (name !== 'mode') {
                return;
            }

            if (values.mode === 'exam') {
                form.setValue('limit', DEFAULT_EXAM_LIMIT, { shouldValidate: true });
            } else if (values.limit === DEFAULT_EXAM_LIMIT) {
                form.setValue('limit', DEFAULT_LIMIT, { shouldValidate: true });
            }
        });

        return () => subscription.unsubscribe();
    }, [form]);

    return {
        form,
        normalizeQuestionLimit,
        bounds: { minLimit: MIN_LIMIT, maxLimit: MAX_LIMIT },
    };
};
