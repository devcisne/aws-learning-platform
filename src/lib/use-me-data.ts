'use client';

import type {
    MeProgressQueryDto,
    MeProgressResponseDto,
    MeRecommendationsQueryDto,
    MeRecommendationsResponseDto,
} from '@/types/progress';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from './api-error';
import { useAuth } from './auth-context';
import { fetchMeProgress, fetchMeRecommendations } from './me-api';

export type MeDataState<T> =
    | { status: 'loading' }
    | { status: 'signed-out' }
    | { status: 'error'; error: string }
    | { status: 'success'; data: T };

// authedFetch already refreshes and retries once on 401, so a 401 reaching here means no session.
const toMeDataState = <T>(
    authStatus: ReturnType<typeof useAuth>['status'],
    query: UseQueryResult<T>,
): MeDataState<T> => {
    if (authStatus === 'loading') return { status: 'loading' };
    if (authStatus === 'unauthenticated') return { status: 'signed-out' };
    if (query.isPending) return { status: 'loading' };
    if (query.isError) {
        if (query.error instanceof ApiError && query.error.status === 401) return { status: 'signed-out' };
        return { status: 'error', error: query.error.message };
    }
    return { status: 'success', data: query.data };
};

// Client errors (401 after the refresh-and-retry, 400 for bad filters) won't succeed on retry.
const MAX_RETRIES = 2;
const retryUnlessClientError = (failureCount: number, error: Error): boolean =>
    !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < MAX_RETRIES;

export const useMeProgress = (filters: MeProgressQueryDto): MeDataState<MeProgressResponseDto> => {
    const { authedFetch, status } = useAuth();
    const query = useQuery({
        queryKey: ['me', 'progress', filters],
        queryFn: () => fetchMeProgress(filters, authedFetch),
        enabled: status === 'authenticated',
        retry: retryUnlessClientError,
    });

    return toMeDataState(status, query);
};

export const useMeRecommendations = (filters: MeRecommendationsQueryDto): MeDataState<MeRecommendationsResponseDto> => {
    const { authedFetch, status } = useAuth();
    const query = useQuery({
        queryKey: ['me', 'recommendations', filters],
        queryFn: () => fetchMeRecommendations(filters, authedFetch),
        enabled: status === 'authenticated',
        retry: retryUnlessClientError,
    });

    return toMeDataState(status, query);
};
