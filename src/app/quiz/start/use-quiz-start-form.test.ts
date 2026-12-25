import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../actions', () => ({ startQuiz: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), unstable_rethrow: vi.fn() }));

const { normalizeQuestionLimit, useQuizStartForm } = await import('./use-quiz-start-form');

const PRESET = { mode: 'topic', topicSlug: 'lambda' } as const;

describe('useQuizStartForm', () => {
    it('starts with 10 questions', () => {
        const { result } = renderHook(() => useQuizStartForm(PRESET));

        expect(result.current.form.getValues('limit')).toBe(10);
    });

    it('defaults to 65 questions when exam mode is chosen', () => {
        const { result } = renderHook(() => useQuizStartForm(PRESET));

        act(() => result.current.form.setValue('mode', 'exam'));

        expect(result.current.form.getValues('limit')).toBe(65);
    });

    it('restores 10 questions when leaving exam mode with the exam default', () => {
        const { result } = renderHook(() => useQuizStartForm(PRESET));

        act(() => result.current.form.setValue('mode', 'exam'));
        act(() => result.current.form.setValue('mode', 'mixed'));

        expect(result.current.form.getValues('limit')).toBe(10);
    });

    it('keeps a custom count when leaving exam mode', () => {
        const { result } = renderHook(() => useQuizStartForm(PRESET));

        act(() => result.current.form.setValue('mode', 'exam'));
        act(() => result.current.form.setValue('limit', 20));
        act(() => result.current.form.setValue('mode', 'mixed'));

        expect(result.current.form.getValues('limit')).toBe(20);
    });

    it('has a topic only in topic mode, and brings back the preset topic', () => {
        const { result } = renderHook(() => useQuizStartForm(PRESET));
        expect(result.current.form.getValues('topicSlug')).toBe('lambda');

        act(() => result.current.form.setValue('mode', 'mixed'));
        expect(result.current.form.getValues('topicSlug')).toBeUndefined();

        act(() => result.current.form.setValue('mode', 'topic'));
        expect(result.current.form.getValues('topicSlug')).toBe('lambda');
    });
});

describe('normalizeQuestionLimit', () => {
    it.each([
        ['', 1],
        ['abc', 1],
        ['0', 1],
        ['12', 12],
        ['500', 65],
    ])('turns %j into %i', (typed, expected) => {
        expect(normalizeQuestionLimit(typed)).toBe(expected);
    });
});
