import { NextRequest, NextResponse } from 'next/server';
import { ExamCode } from '@aws-learning-platform/types';

const getApiBaseUrl = () => {
    return process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:4000';
};

export const GET = async (
    _request: NextRequest,
    { params }: { params: Promise<{ code: string }> },
) => {
    const { code } = await params;

    if (!Object.values(ExamCode).includes(code as ExamCode)) {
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
