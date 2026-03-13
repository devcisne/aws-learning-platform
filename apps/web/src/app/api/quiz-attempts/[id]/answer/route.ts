import { NextRequest, NextResponse } from 'next/server';
import {
    AuthTokensResponseDto,
    SubmitQuizAttemptAnswerRequestDto,
} from '@aws-learning-platform/types';
import {
    clearRefreshTokenCookie,
    getRefreshTokenFromCookie,
    setRefreshTokenCookie,
} from '@/lib/auth-cookie';
import { getApiBaseUrl } from '@/lib/api-base-url';

export const POST = async (
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) => {
    const { id } = await params;

    let body: SubmitQuizAttemptAnswerRequestDto;

    try {
        body = (await request.json()) as SubmitQuizAttemptAnswerRequestDto;
    } catch {
        return NextResponse.json({ message: 'Invalid JSON body' }, { status: 400 });
    }

    const refreshToken = await getRefreshTokenFromCookie();
    if (!refreshToken) {
        return NextResponse.json({ message: 'Missing refresh token cookie' }, { status: 401 });
    }

    const refreshResponse = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
    });

    if (!refreshResponse.ok) {
        await clearRefreshTokenCookie();
        const refreshError = await refreshResponse.json();
        return NextResponse.json(refreshError, { status: refreshResponse.status });
    }

    const refreshPayload = (await refreshResponse.json()) as Partial<AuthTokensResponseDto> & { message?: string };
    if (!refreshPayload.accessToken || !refreshPayload.refreshToken) {
        await clearRefreshTokenCookie();
        return NextResponse.json({ message: 'Invalid refresh response from auth backend' }, { status: 502 });
    }

    await setRefreshTokenCookie(refreshPayload.refreshToken);

    const apiResponse = await fetch(`${getApiBaseUrl()}/quiz-attempts/${id}/answer`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${refreshPayload.accessToken}`,
        },
        body: JSON.stringify(body),
    });

    const apiResponseBody = await apiResponse.json();
    return NextResponse.json(apiResponseBody, { status: apiResponse.status });
};
