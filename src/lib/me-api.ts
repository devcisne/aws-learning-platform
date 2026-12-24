import type {
    MeProgressQueryDto,
    MeProgressResponseDto,
    MeRecommendationsQueryDto,
    MeRecommendationsResponseDto,
} from '@/types/progress';
import type { FetchLike } from './api-error';
import { throwApiError } from './api-error';
import { getAppBaseUrl } from './app-base-url';
import { toDefinedStringEntries } from './object-mapping';

// Per-user data is fetched from the browser with the in-memory access token (authedFetch).
// Never call these from server components: refreshing there rotates a cookie the browser never receives.
const buildUrl = (path: string, query: Record<string, string | number | undefined>): string => {
    const url = new URL(`${getAppBaseUrl()}${path}`);
    for (const [key, value] of toDefinedStringEntries(query)) {
        url.searchParams.set(key, value);
    }
    return url.toString();
};

export const fetchMeProgress = async (
    query: MeProgressQueryDto,
    fetcher: FetchLike,
): Promise<MeProgressResponseDto> => {
    const apiResponse = await fetcher(buildUrl('/api/me/progress', query), { method: 'GET' });

    if (!apiResponse.ok) await throwApiError(apiResponse, 'Failed to load progress');

    return apiResponse.json() as Promise<MeProgressResponseDto>;
};

export const fetchMeRecommendations = async (
    query: MeRecommendationsQueryDto,
    fetcher: FetchLike,
): Promise<MeRecommendationsResponseDto> => {
    const apiResponse = await fetcher(buildUrl('/api/me/recommendations', query), { method: 'GET' });

    if (!apiResponse.ok) await throwApiError(apiResponse, 'Failed to load recommendations');

    return apiResponse.json() as Promise<MeRecommendationsResponseDto>;
};
