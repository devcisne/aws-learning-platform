import { NextResponse } from 'next/server';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { resolveAccessToken } from '@/lib/resolve-access-token';
import { toDefinedStringEntries } from '@/lib/object-mapping';

const ALLOWED_QUERY_KEYS = ['limit', 'mode', 'minAnswered'] as const;

export const GET = async (request: Request): Promise<NextResponse> => {
    const refreshResult = await resolveAccessToken(request);
    if ('errorResponse' in refreshResult) {
        return refreshResult.errorResponse;
    }

    const incomingUrl = new URL(request.url);
    const apiUrl = new URL(`${getApiBaseUrl()}/me/recommendations`);

    const passthroughQuery = Object.fromEntries(
        ALLOWED_QUERY_KEYS.map((key) => [key, incomingUrl.searchParams.get(key)]),
    );

    for (const [key, value] of toDefinedStringEntries(passthroughQuery)) {
        apiUrl.searchParams.set(key, value);
    }

    const apiResponse = await fetch(apiUrl.toString(), {
        method: 'GET',
        headers: {
            authorization: `Bearer ${refreshResult.accessToken}`,
        },
        cache: 'no-store',
    });

    const apiResponseBody: unknown = await apiResponse.json();
    return NextResponse.json(apiResponseBody, { status: apiResponse.status });
};
