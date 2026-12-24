import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { QuizMode } from '@/types/quiz';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { fetchMeProgress, fetchMeRecommendations } from './me-api';
import { useMeProgress, useMeRecommendations } from './use-me-data';

const auth = vi.hoisted(() => ({ status: 'authenticated', authedFetch: vi.fn() }));
vi.mock('./auth-context', () => ({ useAuth: () => auth }));
vi.mock('./me-api', () => ({ fetchMeProgress: vi.fn(), fetchMeRecommendations: vi.fn() }));

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {children}
    </QueryClientProvider>
);

describe('useMeProgress', () => {
    beforeEach(() => {
        auth.status = 'authenticated';
        vi.mocked(fetchMeProgress).mockReset();
        vi.mocked(fetchMeRecommendations).mockReset();
    });

    it('reports loading and does not fetch while auth is resolving', () => {
        auth.status = 'loading';

        const { result } = renderHook(() => useMeProgress({}), { wrapper });

        expect(result.current.status).toBe('loading');
        expect(fetchMeProgress).not.toHaveBeenCalled();
    });

    it('reports signed-out and does not fetch without a session', () => {
        auth.status = 'unauthenticated';

        const { result } = renderHook(() => useMeProgress({}), { wrapper });

        expect(result.current.status).toBe('signed-out');
        expect(fetchMeProgress).not.toHaveBeenCalled();
    });

    it('fetches with the authenticated fetcher and the given query', async () => {
        vi.mocked(fetchMeProgress).mockResolvedValue({ summary: { attemptsCompleted: 2 } } as never);

        const { result } = renderHook(() => useMeProgress({ mode: 'exam', recentLimit: 5 }), { wrapper });

        await waitFor(() => expect(result.current.status).toBe('success'));
        expect(result.current).toEqual({ status: 'success', data: { summary: { attemptsCompleted: 2 } } });
        expect(fetchMeProgress).toHaveBeenCalledWith({ mode: 'exam', recentLimit: 5 }, auth.authedFetch);
    });

    it('refetches when the query changes', async () => {
        vi.mocked(fetchMeProgress).mockResolvedValue({} as never);
        const initialProps: { mode: QuizMode } = { mode: 'exam' };
        const { rerender, result } = renderHook(({ mode }) => useMeProgress({ mode }), {
            wrapper,
            initialProps,
        });
        await waitFor(() => expect(result.current.status).toBe('success'));

        rerender({ mode: 'topic' });

        await waitFor(() => expect(fetchMeProgress).toHaveBeenCalledTimes(2));
        expect(fetchMeProgress).toHaveBeenLastCalledWith({ mode: 'topic' }, auth.authedFetch);
    });

    it('treats a 401 that survives the refresh-and-retry as signed out', async () => {
        vi.mocked(fetchMeProgress).mockRejectedValue(new ApiError('Unauthorized', 401));

        const { result } = renderHook(() => useMeProgress({}), { wrapper });

        await waitFor(() => expect(result.current.status).toBe('signed-out'));
    });

    it('does not retry a 401 under the app default retry policy', async () => {
        vi.mocked(fetchMeProgress).mockRejectedValue(new ApiError('Unauthorized', 401));
        const defaultWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
        );

        const { result } = renderHook(() => useMeProgress({}), { wrapper: defaultWrapper });

        await waitFor(() => expect(result.current.status).toBe('signed-out'));
        expect(fetchMeProgress).toHaveBeenCalledTimes(1);
    });

    it('retries server errors twice, then reports the error', async () => {
        vi.mocked(fetchMeProgress).mockRejectedValue(new ApiError('Failed to load progress (500)', 500));

        const { result } = renderHook(() => useMeProgress({}), { wrapper });

        await waitFor(() => expect(result.current.status).toBe('error'), { timeout: 5000 });
        expect(result.current).toEqual({ status: 'error', error: 'Failed to load progress (500)' });
        expect(fetchMeProgress).toHaveBeenCalledTimes(3);
    }, 10000);
});

describe('useMeRecommendations', () => {
    it('fetches recommendations with the authenticated fetcher', async () => {
        auth.status = 'authenticated';
        vi.mocked(fetchMeRecommendations).mockResolvedValue({ recommendations: [] } as never);

        const { result } = renderHook(() => useMeRecommendations({ limit: 3 }), { wrapper });

        await waitFor(() => expect(result.current.status).toBe('success'));
        expect(fetchMeRecommendations).toHaveBeenCalledWith({ limit: 3 }, auth.authedFetch);
    });
});
