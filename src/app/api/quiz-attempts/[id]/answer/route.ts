import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import type { SubmitQuizAttemptAnswerRequestDto } from '@/types/quiz';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { resolveAccessToken } from '@/lib/resolve-access-token';

export const POST = async (
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> => {
    const { id } = await params;

    let body: SubmitQuizAttemptAnswerRequestDto;

    try {
        body = (await request.json()) as SubmitQuizAttemptAnswerRequestDto;
    } catch {
        return NextResponse.json({ message: 'Invalid JSON body' }, { status: 400 });
    }

    const refreshResult = await resolveAccessToken(request);

    if ('errorResponse' in refreshResult) {
        return refreshResult.errorResponse;
    }

    const apiResponse = await fetch(`${getApiBaseUrl()}/quiz-attempts/${id}/answer`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${refreshResult.accessToken}`,
        },
        body: JSON.stringify(body),
    });

    const apiResponseBody: unknown = await apiResponse.json();
    return NextResponse.json(apiResponseBody, { status: apiResponse.status });
};
