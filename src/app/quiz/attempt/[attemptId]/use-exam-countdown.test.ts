import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useExamCountdown } from './use-exam-countdown';

const CLIENT_NOW = new Date('2026-11-11T10:00:00.000Z');
const at = (iso: string): number => Date.parse(iso);

describe('useExamCountdown', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(CLIENT_NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('returns null when the attempt has no deadline', () => {
        const { result } = renderHook(() => useExamCountdown({ expiresAt: null, serverTime: null }));

        expect(result.current.remainingSeconds).toBeNull();
    });

    it('corrects for the offset between client and server clocks', () => {
        // Server is 30 s ahead of the client; deadline is 2 min after server time.
        const { result } = renderHook(() =>
            useExamCountdown({
                expiresAt: at('2026-11-11T10:02:30.000Z'),
                serverTime: at('2026-11-11T10:00:30.000Z'),
            }),
        );

        expect(result.current.remainingSeconds).toBe(120);
    });

    it('ticks down once per second', () => {
        const { result } = renderHook(() =>
            useExamCountdown({ expiresAt: at('2026-11-11T10:00:10.000Z'), serverTime: CLIENT_NOW.getTime() }),
        );

        act(() => {
            vi.advanceTimersByTime(3000);
        });
        expect(result.current.remainingSeconds).toBe(7);

        act(() => {
            vi.advanceTimersByTime(3000);
        });
        expect(result.current.remainingSeconds).toBe(4);
    });

    it('stops at zero instead of going negative', () => {
        const { result } = renderHook(() =>
            useExamCountdown({ expiresAt: at('2026-11-11T10:00:02.000Z'), serverTime: CLIENT_NOW.getTime() }),
        );

        act(() => {
            vi.advanceTimersByTime(5000);
        });

        expect(result.current.remainingSeconds).toBe(0);
    });

    it('is already zero when the deadline has passed', () => {
        const { result } = renderHook(() =>
            useExamCountdown({ expiresAt: at('2026-11-11T09:59:00.000Z'), serverTime: CLIENT_NOW.getTime() }),
        );

        expect(result.current.remainingSeconds).toBe(0);
    });

    it('starts again from a newer snapshot from the server', () => {
        const { result, rerender } = renderHook(
            (input: { expiresAt: number; serverTime: number }) => useExamCountdown(input),
            { initialProps: { expiresAt: at('2026-11-11T10:01:00.000Z'), serverTime: CLIENT_NOW.getTime() } },
        );
        expect(result.current.remainingSeconds).toBe(60);

        rerender({ expiresAt: at('2026-11-11T10:01:00.000Z'), serverTime: CLIENT_NOW.getTime() + 20_000 });

        expect(result.current.remainingSeconds).toBe(40);
    });
});
