import { cookies } from 'next/headers';

export const AUTH_REFRESH_COOKIE_NAME = 'alp_refresh_token';

const isProduction = () => {
    return process.env.NODE_ENV === 'production';
};

const getRefreshCookieMaxAgeSeconds = () => {
    return Number(process.env.REFRESH_TOKEN_EXPIRES_IN_SECONDS ?? '2592000');
};

export const setRefreshTokenCookie = async (refreshToken: string): Promise<void> => {
    const cookieStore = await cookies();
    cookieStore.set(AUTH_REFRESH_COOKIE_NAME, refreshToken, {
        httpOnly: true,
        secure: isProduction(),
        sameSite: 'lax',
        path: '/',
        maxAge: getRefreshCookieMaxAgeSeconds(),
    });
};

export const clearRefreshTokenCookie = async (): Promise<void> => {
    const cookieStore = await cookies();
    cookieStore.set(AUTH_REFRESH_COOKIE_NAME, '', {
        httpOnly: true,
        secure: isProduction(),
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
    });
};

export const getRefreshTokenFromCookie = async (): Promise<string | null> => {
    const cookieStore = await cookies();
    return cookieStore.get(AUTH_REFRESH_COOKIE_NAME)?.value ?? null;
};
