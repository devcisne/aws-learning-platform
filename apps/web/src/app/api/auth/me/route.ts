import { NextRequest, NextResponse } from 'next/server';
import { AuthMeResponseDto } from '@aws-learning-platform/types';
import { getApiBaseUrl } from '@/lib/api-base-url';

export const GET = async (request: NextRequest) => {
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
