import { NextResponse } from 'next/server';
import { clearRefreshTokenCookie, getRefreshTokenFromCookie } from '@/lib/auth-cookie';
import { getApiBaseUrl } from '@/lib/api-base-url';

export const POST = async (): Promise<NextResponse> => {
    const refreshToken = await getRefreshTokenFromCookie();

    if (refreshToken) {
        await fetch(`${getApiBaseUrl()}/auth/logout`, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
            body: JSON.stringify({ refreshToken }),
        });
    }

    await clearRefreshTokenCookie();
    return new NextResponse(null, { status: 204 });
};
