import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useExamCountdown } from './use-exam-countdown';

const CLIENT_NOW = new Date('2026-11-11T10:00:00.000Z');

describe('useExamCountdown', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(CLIENT_NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('returns null when the attempt has no deadline', () => {
        const { result } = renderHook(() => useExamCountdown({ expiresAt: null, serverTime: null, onExpire: vi.fn() }));

        expect(result.current.remainingSeconds).toBeNull();
    });

    it('corrects for the offset between client and server clocks', () => {
        // Server is 30 s ahead of the client; deadline is 2 min after server time.
        const { result } = renderHook(() =>
            useExamCountdown({
                expiresAt: '2026-11-11T10:02:30.000Z',
                serverTime: '2026-11-11T10:00:30.000Z',
                onExpire: vi.fn(),
            }),
        );

        expect(result.current.remainingSeconds).toBe(120);
    });

    it('ticks down once per second', () => {
        const { result } = renderHook(() =>
            useExamCountdown({
                expiresAt: '2026-11-11T10:00:10.000Z',
                serverTime: CLIENT_NOW.toISOString(),
                onExpire: vi.fn(),
            }),
        );

        act(() => {
            vi.advanceTimersByTime(3000);
        });

        expect(result.current.remainingSeconds).toBe(7);

        act(() => {
            vi.advanceTimersByTime(1000);
        });
        act(() => {
            vi.advanceTimersByTime(2000);
        });

        expect(result.current.remainingSeconds).toBe(4);
    });

    it('fires onExpire exactly once when reaching zero', () => {
        const onExpire = vi.fn();
        const { result } = renderHook(() =>
            useExamCountdown({
                expiresAt: '2026-11-11T10:00:02.000Z',
                serverTime: CLIENT_NOW.toISOString(),
                onExpire,
            }),
        );

        act(() => {
            vi.advanceTimersByTime(5000);
        });

        expect(result.current.remainingSeconds).toBe(0);
        expect(onExpire).toHaveBeenCalledTimes(1);
    });

    it('fires onExpire immediately when already past the deadline', () => {
        const onExpire = vi.fn();
        renderHook(() =>
            useExamCountdown({
                expiresAt: '2026-11-11T09:59:00.000Z',
                serverTime: CLIENT_NOW.toISOString(),
                onExpire,
            }),
        );

        expect(onExpire).toHaveBeenCalledTimes(1);
    });
});
