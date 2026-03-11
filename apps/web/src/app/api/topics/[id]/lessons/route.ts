import { NextRequest, NextResponse } from 'next/server';

function getApiBaseUrl() {
    return process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:4000';
}

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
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
}
