import { NextResponse } from 'next/server';
import {
    AuthSessionResponseDto,
    AuthTokensResponseDto,
} from '@aws-learning-platform/types';
import {
    clearRefreshTokenCookie,
    getRefreshTokenFromCookie,
    setRefreshTokenCookie,
} from '@/lib/auth-cookie';

const getApiBaseUrl = () => {
    return process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:4000';
};

export const POST = async () => {
    const refreshToken = await getRefreshTokenFromCookie();
    if (!refreshToken) {
        return NextResponse.json({ message: 'Missing refresh token cookie' }, { status: 401 });
    }

    const apiResponse = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
    });

    const data = (await apiResponse.json()) as Partial<AuthTokensResponseDto> & { message?: string };

    if (!apiResponse.ok) {
        await clearRefreshTokenCookie();
        return NextResponse.json(data, { status: apiResponse.status });
    }

    if (!data.refreshToken || !data.accessToken || !data.user) {
        await clearRefreshTokenCookie();
        return NextResponse.json({ message: 'Missing refresh token from auth backend' }, { status: 502 });
    }

    await setRefreshTokenCookie(data.refreshToken);

    const responseBody: AuthSessionResponseDto = {
        accessToken: data.accessToken,
        user: data.user,
    };

    return NextResponse.json(responseBody, {
        status: apiResponse.status,
    });
};
