import { AuthSessionResponseDto } from '@aws-learning-platform/types';

type CreateAuthedFetchOptions = {
    getAccessToken: () => string | null;
    refreshSession: () => Promise<AuthSessionResponseDto | null>;
};

let inFlightRefresh: Promise<AuthSessionResponseDto | null> | null = null;

const resolveRefresh = async (
    refreshSession: () => Promise<AuthSessionResponseDto | null>,
): Promise<AuthSessionResponseDto | null> => {
    if (!inFlightRefresh) {
        inFlightRefresh = refreshSession().finally(() => {
            inFlightRefresh = null;
        });
    }

    return inFlightRefresh;
};

export const createAuthedFetch = ({
    getAccessToken,
    refreshSession,
}: CreateAuthedFetchOptions) => {
    return async function authedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const execute = (token: string) => {
            const headers = new Headers(init?.headers);
            headers.set('authorization', `Bearer ${token}`);
            return fetch(input, { ...init, headers });
        };

        let token = getAccessToken();
        if (!token) {
            token = (await resolveRefresh(refreshSession))?.accessToken ?? null;
        }

        if (!token) {
            return new Response(JSON.stringify({ message: 'Unauthorized' }), {
                status: 401,
                headers: { 'content-type': 'application/json' },
            });
        }

        for (let attempt = 0; attempt < 2; attempt++) {
            const response = await execute(token);
            if (response.status !== 401) {
                return response;
            }

            if (attempt === 1) {
                return response;
            }

            token = (await resolveRefresh(refreshSession))?.accessToken ?? null;
            if (!token) {
                return response;
            }
        }

        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
        });
    };
};
