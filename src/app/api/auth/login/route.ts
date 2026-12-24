import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import type { AuthSessionResponseDto, AuthTokensResponseDto } from '@/types/auth';
import { clearRefreshTokenCookie, setRefreshTokenCookie } from '@/lib/auth-cookie';
import { getApiBaseUrl } from '@/lib/api-base-url';

export const POST = async (request: NextRequest): Promise<NextResponse> => {
    const payload: unknown = await request.json();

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
