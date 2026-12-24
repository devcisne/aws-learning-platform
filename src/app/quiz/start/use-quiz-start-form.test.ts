import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useQuizStartForm } from './use-quiz-start-form';

describe('useQuizStartForm', () => {
    it('starts with 10 questions', () => {
        const { result } = renderHook(() => useQuizStartForm());

        expect(result.current.form.getValues('limit')).toBe(10);
    });

    it('defaults to 65 questions when exam mode is chosen', () => {
        const { result } = renderHook(() => useQuizStartForm());

        act(() => result.current.form.setValue('mode', 'exam'));

        expect(result.current.form.getValues('limit')).toBe(65);
    });

    it('restores 10 questions when leaving exam mode with the exam default', () => {
        const { result } = renderHook(() => useQuizStartForm());

        act(() => result.current.form.setValue('mode', 'exam'));
        act(() => result.current.form.setValue('mode', 'mixed'));

        expect(result.current.form.getValues('limit')).toBe(10);
    });

    it('keeps a custom count when leaving exam mode', () => {
        const { result } = renderHook(() => useQuizStartForm());

        act(() => result.current.form.setValue('mode', 'exam'));
        act(() => result.current.form.setValue('limit', 20));
        act(() => result.current.form.setValue('mode', 'mixed'));

        expect(result.current.form.getValues('limit')).toBe(20);
    });
});
