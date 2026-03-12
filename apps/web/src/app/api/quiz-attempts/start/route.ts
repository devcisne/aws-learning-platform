import { NextRequest, NextResponse } from 'next/server';
import { StartQuizAttemptRequestDto } from '@aws-learning-platform/types';

function getApiBaseUrl() {
    return process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:4000';
}

type StartQuizAttemptBody = StartQuizAttemptRequestDto & {
    token?: string;
};

export async function POST(request: NextRequest) {
    let body: StartQuizAttemptBody;

    try {
        body = (await request.json()) as StartQuizAttemptBody;
    } catch {
        return NextResponse.json({ message: 'Invalid JSON body' }, { status: 400 });
    }

    const token = request.headers.get('x-access-token') || body.token;
    if (!token) {
        return NextResponse.json({ message: 'Missing access token' }, { status: 401 });
    }

    const payload: StartQuizAttemptRequestDto = {
        mode: body.mode,
        topicId: body.topicId,
        limit: body.limit,
    };

    const apiResponse = await fetch(`${getApiBaseUrl()}/quiz-attempts/start`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
    });

    const apiResponseBody = await apiResponse.text();

    return new NextResponse(apiResponseBody, {
        status: apiResponse.status,
        headers: {
            'content-type': apiResponse.headers.get('content-type') ?? 'application/json',
        },
    });
}
