import { z } from 'zod';
import { QUIZ_MODES, type QuizMode } from './attempt-values';

// This module has no server-only code on purpose: the quiz start form validates with the very schema the server
// applies again.

export const MAX_QUESTION_LIMIT = 65;
export const DEFAULT_QUESTION_LIMIT = 10;
// The real exam has 65 questions.
export const DEFAULT_EXAM_QUESTION_LIMIT = 65;

export const defaultLimitFor = (mode: QuizMode): number =>
    mode === 'exam' ? DEFAULT_EXAM_QUESTION_LIMIT : DEFAULT_QUESTION_LIMIT;

const attemptIdSchema = z.string({ error: 'Choose a quiz attempt.' }).min(1, 'Choose a quiz attempt.');

export const startAttemptSchema = z
    .object({
        mode: z.enum(QUIZ_MODES, { error: 'Choose a quiz mode.' }),
        topicSlug: z.string().min(1, 'Choose a topic.').optional(),
        limit: z
            .int('The number of questions must be a whole number.')
            .min(1, 'Ask for at least 1 question.')
            .max(MAX_QUESTION_LIMIT, `Ask for at most ${MAX_QUESTION_LIMIT} questions.`)
            .optional(),
    })
    .refine((input) => input.mode !== 'topic' || input.topicSlug !== undefined, {
        error: 'Choose a topic for a topic quiz.',
        path: ['topicSlug'],
    })
    .refine((input) => input.mode === 'topic' || input.topicSlug === undefined, {
        error: 'A topic can only be chosen for a topic quiz.',
        path: ['topicSlug'],
    });
export type StartAttemptInput = z.input<typeof startAttemptSchema>;

// Reading an attempt needs nothing but its id.
export const attemptRefSchema = z.object({ attemptId: attemptIdSchema });
export type AttemptRefInput = z.input<typeof attemptRefSchema>;

// `automatic` marks a finish the page sent because its countdown reached zero, not one the person asked for. The
// countdown runs on the device clock, so the server only accepts such a finish once the deadline has passed.
export const finishAttemptSchema = attemptRefSchema.extend({ automatic: z.boolean().optional() });
export type FinishAttemptInput = z.input<typeof finishAttemptSchema>;

// Whether the selection fits the question (one option for `single`, at least two for `multi`, all of them the
// question's own) is checked against the attempt's copy of the question, which the browser does not have.
export const answerSchema = z.object({
    attemptId: attemptIdSchema,
    questionKey: z.string({ error: 'Choose a question.' }).min(1, 'Choose a question.'),
    selectedOptionIds: z
        .array(z.string().min(1), { error: 'Select at least one option.' })
        .min(1, 'Select at least one option.')
        .refine((ids) => new Set(ids).size === ids.length, 'Each option can only be selected once.'),
});
export type AnswerInput = z.input<typeof answerSchema>;
