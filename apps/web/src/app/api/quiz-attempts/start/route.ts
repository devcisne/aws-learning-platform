import { NextRequest, NextResponse } from 'next/server';
import {
    StartQuizAttemptRequestDto,
} from '@aws-learning-platform/types';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { resolveAccessToken } from '@/lib/resolve-access-token';

export const POST = async (request: NextRequest) => {
    let body: StartQuizAttemptRequestDto;

    try {
        body = (await request.json()) as StartQuizAttemptRequestDto;
    } catch {
        return NextResponse.json({ message: 'Invalid JSON body' }, { status: 400 });
    }

    const refreshResult = await resolveAccessToken(request);
    if ('errorResponse' in refreshResult) {
        return refreshResult.errorResponse;
    }

    const payload: StartQuizAttemptRequestDto = {
        mode: body.mode,
        topicId: body.topicId,
        limit: body.limit,
    };

    const apiResponse = await fetch(`${getApiBaseUrl()}/quiz-attempts/start`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${refreshResult.accessToken}`,
        },
        body: JSON.stringify(payload),
    });

    const apiResponseBody = await apiResponse.json();
    return NextResponse.json(apiResponseBody, { status: apiResponse.status });
};
