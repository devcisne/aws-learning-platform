import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { fetchMeProgress, fetchMeRecommendations } from './me-api';

const jsonResponse = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('fetchMeProgress', () => {
    it('passes defined query params through and returns the payload', async () => {
        const fetcher = vi.fn().mockResolvedValue(jsonResponse({ summary: { attemptsCompleted: 1 } }));

        const result = await fetchMeProgress({ mode: 'exam', recentLimit: 5, from: undefined }, fetcher);

        const url = new URL(String(fetcher.mock.calls[0]?.[0]));
        expect(url.pathname).toBe('/api/me/progress');
        expect(Object.fromEntries(url.searchParams)).toEqual({ mode: 'exam', recentLimit: '5' });
        expect(result).toEqual({ summary: { attemptsCompleted: 1 } });
    });

    it('throws a typed ApiError carrying the status', async () => {
        const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'Unauthorized' }, 401));

        const error = await fetchMeProgress({}, fetcher).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ status: 401, message: 'Unauthorized' });
    });
});

describe('fetchMeRecommendations', () => {
    it('passes defined query params through and returns the payload', async () => {
        const fetcher = vi.fn().mockResolvedValue(jsonResponse({ recommendations: [] }));

        const result = await fetchMeRecommendations({ limit: 3, minAnswered: 2 }, fetcher);

        const url = new URL(String(fetcher.mock.calls[0]?.[0]));
        expect(url.pathname).toBe('/api/me/recommendations');
        expect(Object.fromEntries(url.searchParams)).toEqual({ limit: '3', minAnswered: '2' });
        expect(result).toEqual({ recommendations: [] });
    });

    it('throws a typed ApiError carrying the status', async () => {
        const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'Boom' }, 500));

        await expect(fetchMeRecommendations({}, fetcher)).rejects.toMatchObject({ status: 500, message: 'Boom' });
    });
});
