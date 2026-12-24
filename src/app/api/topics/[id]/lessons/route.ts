import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getApiBaseUrl } from '@/lib/api-base-url';

export const GET = async (
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> => {
    const { id } = await params;

    const apiResponse = await fetch(`${getApiBaseUrl()}/topics/${id}/lessons`, {
        cache: 'no-store',
    });

    const apiResponseBody = await apiResponse.text();

    return new NextResponse(apiResponseBody, {
        status: apiResponse.status,
        headers: {
            'content-type': apiResponse.headers.get('content-type') ?? 'application/json',
        },
    });
};
