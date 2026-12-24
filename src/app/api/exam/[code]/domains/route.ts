import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { ExamCode } from '@/types/exam';
import { getApiBaseUrl } from '@/lib/api-base-url';

export const GET = async (
    _request: NextRequest,
    { params }: { params: Promise<{ code: string }> },
): Promise<NextResponse> => {
    const { code } = await params;

    if (!Object.values<string>(ExamCode).includes(code)) {
        return NextResponse.json({ message: `Unsupported exam code: ${code}` }, { status: 400 });
    }

    const apiResponse = await fetch(`${getApiBaseUrl()}/exam/${code}/domains`, {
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
