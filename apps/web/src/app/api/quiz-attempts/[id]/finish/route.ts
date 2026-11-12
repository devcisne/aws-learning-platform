import { NextRequest, NextResponse } from 'next/server';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { resolveAccessToken } from '@/lib/resolve-access-token';

export const POST = async (
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) => {
    const { id } = await params;

    const refreshResult = await resolveAccessToken(request);
    if ('errorResponse' in refreshResult) {
        return refreshResult.errorResponse;
    }

    const apiResponse = await fetch(`${getApiBaseUrl()}/quiz-attempts/${id}/finish`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${refreshResult.accessToken}`,
        },
    });

    const apiResponseBody = await apiResponse.json();
    return NextResponse.json(apiResponseBody, { status: apiResponse.status });
};
