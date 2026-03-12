import { NextRequest, NextResponse } from 'next/server';
import {
    AuthSessionResponseDto,
    AuthTokensResponseDto,
} from '@aws-learning-platform/types';
import { clearRefreshTokenCookie, setRefreshTokenCookie } from '@/lib/auth-cookie';

const getApiBaseUrl = () => {
    return process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:4000';
};

export const POST = async (request: NextRequest) => {
    const payload = await request.json();

    const apiResponse = await fetch(`${getApiBaseUrl()}/auth/login`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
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
