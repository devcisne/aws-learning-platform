import { describe, expect, it } from 'vitest';
import {
    answerSchema,
    attemptRefSchema,
    DEFAULT_EXAM_QUESTION_LIMIT,
    DEFAULT_QUESTION_LIMIT,
    defaultLimitFor,
    finishAttemptSchema,
    startAttemptSchema,
} from './schemas';

const messagesOf = (result: { success: boolean; error?: { issues: { message: string }[] } }): string[] =>
    result.error?.issues.map((issue) => issue.message) ?? [];

describe('defaultLimitFor', () => {
    it('gives each mode the default size of the specification', () => {
        expect(defaultLimitFor('topic')).toBe(DEFAULT_QUESTION_LIMIT);
        expect(defaultLimitFor('mixed')).toBe(10);
        expect(defaultLimitFor('exam')).toBe(DEFAULT_EXAM_QUESTION_LIMIT);
        expect(DEFAULT_EXAM_QUESTION_LIMIT).toBe(65);
    });
});

describe('startAttemptSchema', () => {
    it.each([
        { mode: 'topic', topicSlug: 'lambda' },
        { mode: 'mixed' },
        { mode: 'exam', limit: 65 },
        { mode: 'mixed', limit: 1 },
    ])('accepts %o', (input) => {
        expect(startAttemptSchema.safeParse(input).success).toBe(true);
    });

    it('asks for a topic in topic mode and names the field', () => {
        const result = startAttemptSchema.safeParse({ mode: 'topic' });

        expect(messagesOf(result)).toEqual(['Choose a topic for a topic quiz.']);
        expect(result.error?.issues[0]?.path).toEqual(['topicSlug']);
    });

    it.each(['mixed', 'exam'])('refuses a topic in %s mode', (mode) => {
        const result = startAttemptSchema.safeParse({ mode, topicSlug: 'lambda' });

        expect(messagesOf(result)).toEqual(['A topic can only be chosen for a topic quiz.']);
    });

    it.each([0, 66, 2.5, '10', null])('refuses a limit of %o', (limit) => {
        expect(startAttemptSchema.safeParse({ mode: 'mixed', limit }).success).toBe(false);
    });

    it.each([{}, { mode: 'practice' }, { mode: 7 }, null])('refuses a missing or unknown mode in %o', (input) => {
        expect(startAttemptSchema.safeParse(input).success).toBe(false);
    });

    it('refuses an empty topic', () => {
        expect(startAttemptSchema.safeParse({ mode: 'topic', topicSlug: '' }).success).toBe(false);
    });
});

describe('answerSchema', () => {
    const valid = { attemptId: 'attempt-1', questionKey: 'q-1', selectedOptionIds: ['a', 'c'] };

    it('accepts an answer', () => {
        expect(answerSchema.parse(valid)).toEqual(valid);
    });

    it('refuses an empty selection', () => {
        expect(messagesOf(answerSchema.safeParse({ ...valid, selectedOptionIds: [] }))).toEqual([
            'Select at least one option.',
        ]);
    });

    it('refuses the same option twice', () => {
        expect(messagesOf(answerSchema.safeParse({ ...valid, selectedOptionIds: ['a', 'a'] }))).toEqual([
            'Each option can only be selected once.',
        ]);
    });

    it.each([{ attemptId: '' }, { questionKey: '' }, { selectedOptionIds: 'a' }, { selectedOptionIds: [1] }])(
        'refuses %o',
        (override) => {
            expect(answerSchema.safeParse({ ...valid, ...override }).success).toBe(false);
        },
    );
});

describe('finishAttemptSchema', () => {
    it('needs an attempt id, and takes an optional automatic flag', () => {
        expect(finishAttemptSchema.safeParse({ attemptId: 'x' }).success).toBe(true);
        expect(finishAttemptSchema.safeParse({ attemptId: 'x', automatic: true }).success).toBe(true);
        expect(finishAttemptSchema.safeParse({ attemptId: '' }).success).toBe(false);
        expect(finishAttemptSchema.safeParse({ attemptId: 'x', automatic: 'yes' }).success).toBe(false);
    });
});

describe('attemptRefSchema', () => {
    it('needs an attempt id', () => {
        expect(attemptRefSchema.safeParse({ attemptId: 'x' }).success).toBe(true);
        expect(attemptRefSchema.safeParse({ attemptId: '' }).success).toBe(false);
        expect(attemptRefSchema.safeParse({}).success).toBe(false);
    });
});
