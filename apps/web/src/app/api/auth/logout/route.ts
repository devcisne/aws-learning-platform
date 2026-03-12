import { NextResponse } from 'next/server';
import {
    clearRefreshTokenCookie,
    getRefreshTokenFromCookie,
} from '@/lib/auth-cookie';

const getApiBaseUrl = () => {
    return process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:4000';
};

export const POST = async () => {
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
