import { NextResponse } from 'next/server';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { refreshAccessToken } from '@/lib/refresh-access-token';

export const GET = async (request: Request) => {
    const requestUrl = new URL(request.url);
    const query = requestUrl.searchParams.toString();
    const endpoint = query ? `${getApiBaseUrl()}/me/progress?${query}` : `${getApiBaseUrl()}/me/progress`;
    const incomingAuthorizationHeader = request.headers.get('authorization');

    // If caller already has a bearer token (e.g. client authedFetch), trust that first.
    if (incomingAuthorizationHeader) {
        const directResponse = await fetch(endpoint, {
            method: 'GET',
            headers: {
                authorization: incomingAuthorizationHeader,
            },
            cache: 'no-store',
        });

        // Only fall back to refresh when token is actually rejected.
        if (directResponse.status !== 401) {
            const directBody = await directResponse.json();
            return NextResponse.json(directBody, { status: directResponse.status });
        }
    }

    // Cookie-based fallback for SSR/bootstrap flows.
    const refreshResult = await refreshAccessToken();
    if ('errorResponse' in refreshResult) {
        return refreshResult.errorResponse;
    }

    const apiResponse = await fetch(endpoint, {
        method: 'GET',
        headers: {
            authorization: `Bearer ${refreshResult.accessToken}`,
        },
        cache: 'no-store',
    });

    const apiResponseBody = await apiResponse.json();
    return NextResponse.json(apiResponseBody, { status: apiResponse.status });
};
