import { cookies } from 'next/headers';

export const AUTH_REFRESH_COOKIE_NAME = 'alp_refresh_token';

function isProduction() {
    return process.env.NODE_ENV === 'production';
}

function getRefreshCookieMaxAgeSeconds() {
    return Number(process.env.REFRESH_TOKEN_EXPIRES_IN_SECONDS ?? '2592000');
}

export async function setRefreshTokenCookie(refreshToken: string) {
    const cookieStore = await cookies();
    cookieStore.set(AUTH_REFRESH_COOKIE_NAME, refreshToken, {
        httpOnly: true,
        secure: isProduction(),
        sameSite: 'lax',
        path: '/',
        maxAge: getRefreshCookieMaxAgeSeconds(),
    });
}

export async function clearRefreshTokenCookie() {
    const cookieStore = await cookies();
    cookieStore.set(AUTH_REFRESH_COOKIE_NAME, '', {
        httpOnly: true,
        secure: isProduction(),
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
    });
}

export async function getRefreshTokenFromCookie(): Promise<string | null> {
    const cookieStore = await cookies();
    return cookieStore.get(AUTH_REFRESH_COOKIE_NAME)?.value ?? null;
}
