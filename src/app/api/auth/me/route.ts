import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import type { AuthMeResponseDto } from '@/types/auth';
import { getApiBaseUrl } from '@/lib/api-base-url';

export const GET = async (request: NextRequest): Promise<NextResponse> => {
    const token = request.headers.get('authorization');
    if (!token) {
        return NextResponse.json({ message: 'Missing authorization header' }, { status: 401 });
    }

    const apiResponse = await fetch(`${getApiBaseUrl()}/auth/me`, {
        method: 'GET',
        headers: {
            authorization: token,
        },
        cache: 'no-store',
    });

    const data = (await apiResponse.json()) as AuthMeResponseDto | { message?: string };
    return NextResponse.json(data, { status: apiResponse.status });
};
