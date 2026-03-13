'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

const MIN_LIMIT = 1;
const MAX_LIMIT = 65;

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
            limit: 10,
        },
    });

    return {
        form,
        normalizeQuestionLimit,
        bounds: { minLimit: MIN_LIMIT, maxLimit: MAX_LIMIT },
    };
};
