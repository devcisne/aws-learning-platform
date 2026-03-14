import { NextResponse } from 'next/server';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { refreshAccessToken } from '@/lib/refresh-access-token';

export const GET = async () => {
    const refreshResult = await refreshAccessToken();
    if ('errorResponse' in refreshResult) {
        return refreshResult.errorResponse;
    }

    const apiResponse = await fetch(`${getApiBaseUrl()}/me/progress`, {
        method: 'GET',
        headers: {
            authorization: `Bearer ${refreshResult.accessToken}`,
        },
        cache: 'no-store',
    });

    const apiResponseBody = await apiResponse.json();
    return NextResponse.json(apiResponseBody, { status: apiResponse.status });
};
