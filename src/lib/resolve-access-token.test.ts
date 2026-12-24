// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveAccessToken } from './resolve-access-token';

const cookieStore = {
    get: vi.fn(),
    set: vi.fn(),
};

vi.mock('next/headers', () => ({
    cookies: () => Promise.resolve(cookieStore),
}));

const fetchMock = vi.fn();

const requestWith = (headers: Record<string, string> = {}): Request =>
    new Request('http://localhost:3000/api/me/progress', { headers });

describe('resolveAccessToken', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        fetchMock.mockReset();
        cookieStore.get.mockReset();
        cookieStore.set.mockReset();
    });

    it('uses a supplied bearer token without refreshing', async () => {
        cookieStore.get.mockReturnValue({ value: 'refresh-token' });

        const result = await resolveAccessToken(requestWith({ authorization: 'Bearer access-from-browser' }));

        expect(result).toEqual({ accessToken: 'access-from-browser' });
        expect(fetchMock).not.toHaveBeenCalled();
        expect(cookieStore.set).not.toHaveBeenCalled();
    });

    it('falls back to the refresh cookie when no bearer token is supplied', async () => {
        cookieStore.get.mockReturnValue({ value: 'refresh-token' });
        fetchMock.mockResolvedValue(Response.json({ accessToken: 'fresh-access', refreshToken: 'rotated-refresh' }));

        const result = await resolveAccessToken(requestWith());

        expect(result).toEqual({ accessToken: 'fresh-access' });
        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringMatching(/\/auth\/refresh$/),
            expect.objectContaining({ method: 'POST', body: JSON.stringify({ refreshToken: 'refresh-token' }) }),
        );
        expect(cookieStore.set).toHaveBeenCalledWith('alp_refresh_token', 'rotated-refresh', expect.any(Object));
    });

    it('ignores a malformed authorization header and falls back to the cookie', async () => {
        cookieStore.get.mockReturnValue({ value: 'refresh-token' });
        fetchMock.mockResolvedValue(Response.json({ accessToken: 'fresh-access', refreshToken: 'rotated-refresh' }));

        const result = await resolveAccessToken(requestWith({ authorization: 'Basic abc' }));

        expect(result).toEqual({ accessToken: 'fresh-access' });
    });

    it('returns a 401 response when there is neither a bearer token nor a refresh cookie', async () => {
        cookieStore.get.mockReturnValue(undefined);

        const result = await resolveAccessToken(requestWith());

        expect('errorResponse' in result && result.errorResponse.status).toBe(401);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
