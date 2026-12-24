import type { RefreshTokenResult } from '@/lib/refresh-access-token';
import { refreshAccessToken } from '@/lib/refresh-access-token';

const BEARER_PREFIX = 'bearer ';

// Prefer the access token the browser already holds; refresh from the cookie only when none is sent.
// Refreshing rotates the refresh token, so doing it on every call (or from a server render, whose
// response never reaches the browser) leaves the browser with a revoked token.
export const resolveAccessToken = async (request: Request): Promise<RefreshTokenResult> => {
    const authorization = request.headers.get('authorization') ?? '';

    if (authorization.toLowerCase().startsWith(BEARER_PREFIX)) {
        const accessToken = authorization.slice(BEARER_PREFIX.length).trim();
        if (accessToken) {
            return { accessToken };
        }
    }

    return refreshAccessToken();
};
