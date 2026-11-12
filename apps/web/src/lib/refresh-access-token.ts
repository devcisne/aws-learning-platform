import { AuthTokensResponseDto } from '@aws-learning-platform/types';
import { NextResponse } from 'next/server';
import {
    clearRefreshTokenCookie,
    getRefreshTokenFromCookie,
    setRefreshTokenCookie,
} from '@/lib/auth-cookie';
import { getApiBaseUrl } from '@/lib/api-base-url';

export type RefreshTokenResult =
    | { accessToken: string }
    | { errorResponse: NextResponse };

export const refreshAccessToken = async (): Promise<RefreshTokenResult> => {
    const refreshToken = await getRefreshTokenFromCookie();
    if (!refreshToken) {
        return {
            errorResponse: NextResponse.json({ message: 'Missing refresh token cookie' }, { status: 401 }),
        };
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
        return {
            errorResponse: NextResponse.json(refreshError, { status: refreshResponse.status }),
        };
    }

    const refreshPayload = (await refreshResponse.json()) as Partial<AuthTokensResponseDto> & { message?: string };
    if (!refreshPayload.accessToken || !refreshPayload.refreshToken) {
        await clearRefreshTokenCookie();
        return {
            errorResponse: NextResponse.json(
                { message: 'Invalid refresh response from auth backend' },
                { status: 502 },
            ),
        };
    }

    await setRefreshTokenCookie(refreshPayload.refreshToken);

    return { accessToken: refreshPayload.accessToken };
};
